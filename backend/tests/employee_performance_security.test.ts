import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/config/db';
import bcrypt from 'bcryptjs';

describe('Phase 4: Employee Performance Management & Security Tests', () => {
  let employeeAToken: string;
  let employeeBToken: string;
  let employeeAId: number;
  let employeeBId: number;
  let cycle1Id: number;
  let goalA1Id: number;
  let goalB1Id: number;
  let reviewAId: number;
  let reviewBId: number;
  let pipAId: number;
  let pipBId: number;

  beforeAll(async () => {
    // 1. Roles & Permissions setup
    const employeeRole = await prisma.role.upsert({
      where: { name: 'EMPLOYEE' },
      update: {},
      create: { name: 'EMPLOYEE' },
    });

    // 2. Department & Position
    const dept = await prisma.department.create({
      data: { name: `Eng_${Date.now()}`, code: `ENG_${Date.now().toString().slice(-4)}` },
    });

    const pos = await prisma.position.create({
      data: { title: `Software Engineer_${Date.now()}`, code: `SWE_${Date.now().toString().slice(-4)}`, departmentId: dept.id },
    });

    const posLead = await prisma.position.create({
      data: { title: `Tech Lead_${Date.now()}`, code: `TL_${Date.now().toString().slice(-4)}`, departmentId: dept.id },
    });

    // 3. Create Employee A and Employee B
    const hash = await bcrypt.hash('SecurePass123!', 10);

    const userA = await prisma.user.create({
      data: {
        email: `emp_perf_a_${Date.now()}@company.local`,
        password: hash,
        isActive: true,
        roles: { create: { roleId: employeeRole.id } },
      },
    });

    const empA = await prisma.employee.create({
      data: {
        employeeId: `EMP-PA-${Date.now().toString().slice(-4)}`,
        firstName: 'Alice',
        lastName: 'Perf',
        email: userA.email,
        departmentId: dept.id,
        positionId: pos.id,
        userId: userA.id,
        status: 'ACTIVE',
      },
    });
    employeeAId = empA.id;

    const userB = await prisma.user.create({
      data: {
        email: `emp_perf_b_${Date.now()}@company.local`,
        password: hash,
        isActive: true,
        roles: { create: { roleId: employeeRole.id } },
      },
    });

    const empB = await prisma.employee.create({
      data: {
        employeeId: `EMP-PB-${Date.now().toString().slice(-4)}`,
        firstName: 'Bob',
        lastName: 'Perf',
        email: userB.email,
        departmentId: dept.id,
        positionId: pos.id,
        userId: userB.id,
        status: 'ACTIVE',
      },
    });
    employeeBId = empB.id;

    // Login A and B
    const loginA = await request(app).post('/api/v1/auth/login').send({
      email: userA.email,
      password: 'SecurePass123!',
    });
    employeeAToken = loginA.body.data.accessToken;

    const loginB = await request(app).post('/api/v1/auth/login').send({
      email: userB.email,
      password: 'SecurePass123!',
    });
    employeeBToken = loginB.body.data.accessToken;

    // 4. Performance Cycle
    const cycle = await prisma.performanceCycle.create({
      data: {
        name: 'Annual Review 2026',
        description: 'Company-wide annual performance evaluation',
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-12-31'),
        status: 'OPEN',
      },
    });
    cycle1Id = cycle.id;

    // 5. KPIs & Goals
    const kpi = await prisma.kPI.create({
      data: {
        name: `Code Quality Metric ${Date.now()}`,
        metric: 'Code test coverage percentage',
      },
    });

    const goalA = await prisma.goal.create({
      data: {
        cycleId: cycle1Id,
        employeeId: employeeAId,
        title: 'Maintain 90% Unit Test Coverage',
        description: 'Ensure all critical backend modules have automated tests',
        weight: 30,
        target: '90%',
        measurement: 'Jest coverage reporter',
        dueDate: new Date('2026-12-15'),
        status: 'IN_PROGRESS',
        kpis: {
          create: {
            kpiId: kpi.id,
            targetValue: 90,
            actualValue: 88,
          },
        },
      },
    });
    goalA1Id = goalA.id;

    const goalB = await prisma.goal.create({
      data: {
        cycleId: cycle1Id,
        employeeId: employeeBId,
        title: 'Confidential Goal for Bob',
        description: 'Bob proprietary assignment',
        weight: 40,
        dueDate: new Date('2026-12-15'),
        status: 'IN_PROGRESS',
      },
    });
    goalB1Id = goalB.id;

    // 6. Review for Employee A (DRAFT) and Review for Employee B (DRAFT)
    const revA = await prisma.performanceReview.create({
      data: {
        cycleId: cycle1Id,
        employeeId: employeeAId,
        status: 'DRAFT',
        overallScore: 4.5, // Note: Should be masked until finalized!
        managerFeedback: 'Secret Manager Draft Note for Alice',
      },
    });
    reviewAId = revA.id;

    const revB = await prisma.performanceReview.create({
      data: {
        cycleId: cycle1Id,
        employeeId: employeeBId,
        status: 'DRAFT',
        overallScore: 3.2,
        managerFeedback: 'Secret Manager Draft Note for Bob',
      },
    });
    reviewBId = revB.id;

    // 7. Promotions: One APPROVED for Alice, one DRAFT for Alice (should be masked), one for Bob
    await prisma.promotionRequest.create({
      data: {
        employeeId: employeeAId,
        currentPositionId: pos.id,
        proposedPositionId: posLead.id,
        reason: 'Outstanding leadership',
        effectiveDate: new Date('2026-06-01'),
        status: 'APPROVED',
        requestedById: userA.id,
      },
    });

    await prisma.promotionRequest.create({
      data: {
        employeeId: employeeAId,
        currentPositionId: pos.id,
        proposedPositionId: posLead.id,
        reason: 'Unapproved tentative promotion deliberation',
        effectiveDate: new Date('2027-01-01'),
        status: 'DRAFT',
        requestedById: userA.id,
      },
    });

    // 8. PIP: One for Alice, one for Bob
    const pipA = await prisma.improvementPlan.create({
      data: {
        employeeId: employeeAId,
        reason: 'Attendance punctuality improvement',
        objective: 'Improve on-time punch rate to 95%',
        startDate: new Date('2026-02-01'),
        endDate: new Date('2026-05-01'),
        status: 'ACTIVE',
        items: {
          create: {
            action: 'Arrive before 09:00 AM daily',
            target: '95% attendance',
            owner: 'Alice Perf',
            dueDate: new Date('2026-04-30'),
            progress: 80,
          },
        },
      },
    });
    pipAId = pipA.id;

    const pipB = await prisma.improvementPlan.create({
      data: {
        employeeId: employeeBId,
        reason: 'Confidential performance plan for Bob',
        objective: 'Fix code defect delivery',
        startDate: new Date('2026-02-01'),
        endDate: new Date('2026-05-01'),
        status: 'ACTIVE',
      },
    });
    pipBId = pipB.id;
  });

  describe('GET /api/v1/employees/me/performance', () => {
    it('returns Alice performance overview with current cycle, goals, and masked unfinalized ratings', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/performance')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const data = res.body.data;

      // Current cycle
      expect(data.currentCycle).toBeDefined();
      expect(data.currentCycle.name).toBe('Annual Review 2026');

      // Goals
      expect(data.goals).toBeDefined();
      expect(data.goals.length).toBe(1);
      expect(data.goals[0].id).toBe(goalA1Id);
      expect(data.goals[0].title).toBe('Maintain 90% Unit Test Coverage');
      expect(data.goals[0].kpis[0].kpi.metric).toBe('Code test coverage percentage');

      // Unfinalized review confidentiality: overallScore and managerFeedback MUST be masked
      expect(data.currentReview).toBeDefined();
      expect(data.currentReview.status).toBe('DRAFT');
      expect(data.currentReview.overallScore).toBeNull();
      expect(data.currentReview.managerFeedback).toBeNull();
      expect(data.currentReview.ratings).toEqual([]);

      // Promotions: ONLY APPROVED promotion is returned (DRAFT is hidden)
      expect(data.promotions).toBeDefined();
      expect(data.promotions.length).toBe(1);
      expect(data.promotions[0].status).toBe('APPROVED');

      // PIP: Alice can see her own PIP
      expect(data.pips).toBeDefined();
      expect(data.pips.length).toBe(1);
      expect(data.pips[0].reason).toBe('Attendance punctuality improvement');
      expect(data.pips[0].items[0].action).toBe('Arrive before 09:00 AM daily');
    });

    it('SECURITY DATA ISOLATION: Alice CANNOT see Bob goals or PIP in performance summary', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/performance')
        .set('Authorization', `Bearer ${employeeAToken}`);

      const data = res.body.data;
      const goalIds = data.goals.map((g: any) => g.id);
      expect(goalIds).not.toContain(goalB1Id);

      const pipIds = data.pips.map((p: any) => p.id);
      expect(pipIds).not.toContain(pipBId);
    });
  });

  describe('GET /api/v1/employees/me/goals', () => {
    it('returns only authenticated employee goals', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/goals')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBe(1);
      expect(res.body[0].id).toBe(goalA1Id);
    });

    it('Bob only sees his own goals', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/goals')
        .set('Authorization', `Bearer ${employeeBToken}`);

      expect(res.status).toBe(200);
      expect(res.body.length).toBe(1);
      expect(res.body[0].id).toBe(goalB1Id);
      expect(res.body[0].title).toBe('Confidential Goal for Bob');
    });
  });

  describe('POST /api/v1/employees/me/self-assessments', () => {
    it('allows Alice to submit a self-assessment narrative for her current review', async () => {
      const res = await request(app)
        .post('/api/v1/employees/me/self-assessments')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          reviewId: reviewAId,
          employeeFeedback: 'I achieved 88% test coverage and mentored junior engineers.',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.employeeFeedback).toBe('I achieved 88% test coverage and mentored junior engineers.');

      // Verify persisted in DB
      const updated = await prisma.performanceReview.findUnique({ where: { id: reviewAId } });
      expect(updated?.employeeFeedback).toContain('I achieved 88% test coverage');
    });

    it('rejects empty self-assessment narrative with 400', async () => {
      const res = await request(app)
        .post('/api/v1/employees/me/self-assessments')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          reviewId: reviewAId,
          employeeFeedback: '   ',
        });

      expect(res.status).toBe(400);
    });

    it('SECURITY IDOR: Alice CANNOT submit self-assessment on Bob review (403 Forbidden)', async () => {
      const res = await request(app)
        .post('/api/v1/employees/me/self-assessments')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          reviewId: reviewBId,
          employeeFeedback: 'Hacked feedback from Alice',
        });

      expect(res.status).toBe(403);
    });
  });

  describe('POST /api/v1/employees/me/reviews/:id/acknowledge & Finalized Visibility', () => {
    it('rejects acknowledging an unfinalized review with 400 Bad Request', async () => {
      const res = await request(app)
        .post(`/api/v1/employees/me/reviews/${reviewAId}/acknowledge`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Only finalized reviews can be acknowledged');
    });

    it('exposes manager feedback and ratings once HR finalizes review, and permits employee acknowledgment', async () => {
      // 1. HR finalizes review and adds ratings
      await prisma.performanceRating.create({
        data: {
          reviewId: reviewAId,
          goalId: goalA1Id,
          rating: 4.5,
          comment: 'Great work maintaining test coverage above standard.',
        },
      });

      await prisma.performanceReview.update({
        where: { id: reviewAId },
        data: {
          status: 'FINALIZED',
          overallScore: 4.5,
          managerFeedback: 'Alice has demonstrated stellar engineering leadership.',
        },
      });

      // 2. Alice retrieves performance overview: ratings and manager feedback are now visible!
      const perfRes = await request(app)
        .get('/api/v1/employees/me/performance')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(perfRes.status).toBe(200);
      const rev = perfRes.body.data.currentReview;
      expect(rev.status).toBe('FINALIZED');
      expect(rev.overallScore).toBe(4.5);
      expect(rev.managerFeedback).toBe('Alice has demonstrated stellar engineering leadership.');
      expect(rev.ratings.length).toBe(1);
      expect(rev.ratings[0].rating).toBe(4.5);
      expect(rev.acknowledgedAt).toBeNull();

      // 3. Alice acknowledges the finalized review
      const ackRes = await request(app)
        .post(`/api/v1/employees/me/reviews/${reviewAId}/acknowledge`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(ackRes.status).toBe(200);
      expect(ackRes.body.success).toBe(true);
      expect(ackRes.body.data.acknowledgedAt).toBeDefined();

      // 4. Verify acknowledgment timestamp is reflected in getMyPerformance
      const afterAckRes = await request(app)
        .get('/api/v1/employees/me/performance')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(afterAckRes.body.data.currentReview.acknowledgedAt).not.toBeNull();
    });

    it('SECURITY IDOR: Bob CANNOT acknowledge Alice review (403 Forbidden)', async () => {
      const res = await request(app)
        .post(`/api/v1/employees/me/reviews/${reviewAId}/acknowledge`)
        .set('Authorization', `Bearer ${employeeBToken}`);

      expect(res.status).toBe(403);
    });

    it('cannot update self-assessment on an already finalized review', async () => {
      const res = await request(app)
        .post('/api/v1/employees/me/self-assessments')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          reviewId: reviewAId,
          employeeFeedback: 'Trying to change self assessment after finalization',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Cannot update self-assessment on a finalized review');
    });
  });
});
