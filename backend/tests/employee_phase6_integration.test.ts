import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/config/db';
import bcrypt from 'bcryptjs';

describe('PHASE 6: End-to-End HRMS Integration & Employee Portal Security Tests', () => {
  let hrHeadToken: string;
  let hrPayrollToken: string;
  let hrLndToken: string;
  let hrPerfToken: string;
  let hrAttendanceToken: string;
  let employeeAToken: string;
  let employeeBToken: string;

  let employeeAId: number;
  let employeeBId: number;
  let userAId: number;
  let userBId: number;
  let deptId: number;
  let posId: number;

  beforeAll(async () => {
    // 1. Ensure Roles
    const roles = [
      'HEAD_OF_HR',
      'HR_PAYROLL',
      'HR_LND',
      'HR_PERFORMANCE',
      'HR_ATTENDANCE',
      'EMPLOYEE',
    ];
    for (const name of roles) {
      await prisma.role.upsert({
        where: { name },
        update: {},
        create: { name },
      });
    }

    // 2. Ensure Permissions
    const permissions = [
      'PAYROLL_CREATE',
      'PAYROLL_READ',
      'PAYROLL_LOCK',
      'PAYROLL_APPROVE',
      'LND_CREATE',
      'LND_READ',
      'LND_UPDATE',
      'PERFORMANCE_CREATE',
      'PERFORMANCE_READ',
      'PERFORMANCE_UPDATE',
      'PERFORMANCE_APPROVE',
      'ATTENDANCE_CREATE',
      'ATTENDANCE_READ',
      'ATTENDANCE_UPDATE',
      'SHIFT_CREATE',
      'LEAVE_CREATE',
      'LEAVE_READ',
      'LEAVE_UPDATE',
      'EMPLOYEE_READ',
      'EMPLOYEE_CREATE',
      'EMPLOYEE_UPDATE',
      'EMPLOYEE_ACTIVATE',
      'USER_READ',
    ];
    for (const action of permissions) {
      await prisma.permission.upsert({
        where: { action },
        update: {},
        create: { action },
      });
    }

    // Assign permissions to roles
    const grantRolePerms = async (roleName: string, perms: string[]) => {
      const r = await prisma.role.findUnique({ where: { name: roleName } });
      if (!r) return;
      for (const action of perms) {
        const p = await prisma.permission.findUnique({ where: { action } });
        if (p) {
          await prisma.rolePermission.upsert({
            where: { roleId_permissionId: { roleId: r.id, permissionId: p.id } },
            update: {},
            create: { roleId: r.id, permissionId: p.id },
          });
        }
      }
    };

    await grantRolePerms('HEAD_OF_HR', permissions);
    await grantRolePerms('HR_PAYROLL', ['PAYROLL_CREATE', 'PAYROLL_READ', 'PAYROLL_LOCK', 'EMPLOYEE_READ']);
    await grantRolePerms('HR_LND', ['LND_CREATE', 'LND_READ', 'LND_UPDATE', 'EMPLOYEE_READ']);
    await grantRolePerms('HR_PERFORMANCE', ['PERFORMANCE_CREATE', 'PERFORMANCE_READ', 'PERFORMANCE_UPDATE', 'PERFORMANCE_APPROVE', 'EMPLOYEE_READ']);
    await grantRolePerms('HR_ATTENDANCE', ['ATTENDANCE_CREATE', 'ATTENDANCE_READ', 'ATTENDANCE_UPDATE', 'SHIFT_CREATE', 'LEAVE_CREATE', 'LEAVE_READ', 'LEAVE_UPDATE', 'EMPLOYEE_READ']);

    // 3. Create Department and Position
    const timestamp = Date.now();
    const dept = await prisma.department.create({
      data: { name: `Engineering_${timestamp}`, code: `ENG_${timestamp.toString().slice(-4)}` },
    });
    deptId = dept.id;

    const pos = await prisma.position.create({
      data: {
        title: `Fullstack Engineer_${timestamp}`,
        code: `FSE_${timestamp.toString().slice(-4)}`,
        departmentId: dept.id,
        salaryMin: 4500,
        salaryMax: 7000,
      },
    });
    posId = pos.id;

    // 4. Provision Users & Employees
    const hash = await bcrypt.hash('SecurePass123!', 10);
    const createUserWithRole = async (email: string, roleName: string) => {
      const role = await prisma.role.findUnique({ where: { name: roleName } });
      return prisma.user.create({
        data: {
          email,
          password: hash,
          isActive: true,
          roles: { create: { roleId: role!.id } },
        },
      });
    };

    const userHead = await createUserWithRole(`head_${timestamp}@company.local`, 'HEAD_OF_HR');
    const userPayroll = await createUserWithRole(`payroll_officer_${timestamp}@company.local`, 'HR_PAYROLL');
    const userLnd = await createUserWithRole(`lnd_officer_${timestamp}@company.local`, 'HR_LND');
    const userPerf = await createUserWithRole(`perf_officer_${timestamp}@company.local`, 'HR_PERFORMANCE');
    const userAttendance = await createUserWithRole(`att_officer_${timestamp}@company.local`, 'HR_ATTENDANCE');

    const userEmpA = await createUserWithRole(`employee_a_${timestamp}@company.local`, 'EMPLOYEE');
    userAId = userEmpA.id;
    const empA = await prisma.employee.create({
      data: {
        employeeId: `EMP-A-${timestamp.toString().slice(-4)}`,
        firstName: 'Alice',
        lastName: 'Anderson',
        email: userEmpA.email,
        phone: '123-456-7890',
        departmentId: deptId,
        positionId: posId,
        userId: userAId,
        status: 'ACTIVE',
      },
    });
    employeeAId = empA.id;

    const userEmpB = await createUserWithRole(`employee_b_${timestamp}@company.local`, 'EMPLOYEE');
    userBId = userEmpB.id;
    const empB = await prisma.employee.create({
      data: {
        employeeId: `EMP-B-${timestamp.toString().slice(-4)}`,
        firstName: 'Bob',
        lastName: 'Baker',
        email: userEmpB.email,
        phone: '987-654-3210',
        departmentId: deptId,
        positionId: posId,
        userId: userBId,
        status: 'ACTIVE',
      },
    });
    employeeBId = empB.id;

    // Compensations for payroll calculation
    await prisma.employeeCompensation.create({
      data: {
        employeeId: employeeAId,
        basicSalary: 5000,
        currency: 'USD',
        effectiveDate: new Date('2026-01-01'),
        status: 'ACTIVE',
      },
    });
    await prisma.employeeCompensation.create({
      data: {
        employeeId: employeeBId,
        basicSalary: 6000,
        currency: 'USD',
        effectiveDate: new Date('2026-01-01'),
        status: 'ACTIVE',
      },
    });

    // Login and store tokens
    const getToken = async (email: string) => {
      const res = await request(app).post('/api/v1/auth/login').send({
        email,
        password: 'SecurePass123!',
      });
      return res.body.data.accessToken;
    };

    hrHeadToken = await getToken(userHead.email);
    hrPayrollToken = await getToken(userPayroll.email);
    hrLndToken = await getToken(userLnd.email);
    hrPerfToken = await getToken(userPerf.email);
    hrAttendanceToken = await getToken(userAttendance.email);
    employeeAToken = await getToken(userEmpA.email);
    employeeBToken = await getToken(userEmpB.email);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // =========================================================================
  // WORKFLOW 1: PAYROLL (HR_PAYROLL -> HEAD_OF_HR -> LOCK -> EMPLOYEE)
  // =========================================================================
  describe('2.1 Payroll Workflow', () => {
    let periodId: number;
    let payslipAId: number;

    it('1. HR_PAYROLL creates a payroll period', async () => {
      const res = await request(app)
        .post('/api/v1/payroll/periods')
        .set('Authorization', `Bearer ${hrPayrollToken}`)
        .send({
          name: `November 2026 Period_${Date.now()}`,
          startDate: '2026-11-01T00:00:00.000Z',
          endDate: '2026-11-30T23:59:59.000Z',
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.status).toBe('DRAFT');
      periodId = res.body.id;
    });

    it('2. HR_PAYROLL calculates payroll for the period', async () => {
      const res = await request(app)
        .post(`/api/v1/payroll/periods/${periodId}/calculate`)
        .set('Authorization', `Bearer ${hrPayrollToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const periodRes = await request(app)
        .get(`/api/v1/payroll/periods/${periodId}`)
        .set('Authorization', `Bearer ${hrPayrollToken}`);
      expect(periodRes.status).toBe(200);
      expect(periodRes.body.status).toBe('CALCULATED');
    });

    it('Employee cannot view unreleased/unapproved payslip', async () => {
      const res = await request(app)
        .get('/api/v1/payroll/payslips/my')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });

    it('3. HR_PAYROLL submits the payroll period for approval', async () => {
      const res = await request(app)
        .post(`/api/v1/payroll/periods/${periodId}/submit`)
        .set('Authorization', `Bearer ${hrPayrollToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('PENDING_APPROVAL');
    });

    it('4. HEAD_OF_HR approves the payroll period', async () => {
      const res = await request(app)
        .post(`/api/v1/payroll/periods/${periodId}/approve`)
        .set('Authorization', `Bearer ${hrHeadToken}`)
        .send({ comments: 'Approved by Head of HR after verification' });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('APPROVED');
    });

    it('5. Authorized payroll processing locks it', async () => {
      const res = await request(app)
        .post(`/api/v1/payroll/periods/${periodId}/lock`)
        .set('Authorization', `Bearer ${hrPayrollToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('LOCKED');
    });

    it('6-7. Employee logs in and verifies their own released payslip', async () => {
      const res = await request(app)
        .get('/api/v1/payroll/payslips/my')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);

      const payslip = res.body.find((p: any) => p.payrollPeriodId === periodId);
      expect(payslip).toBeDefined();
      expect(payslip.employeeId).toBe(employeeAId);
      expect(payslip.basicSalary).toBe(5000);
      expect(payslip.netSalary).toBe(5000);
      payslipAId = payslip.id;

      // Also verify through /employees/me/payslips
      const aliasRes = await request(app)
        .get('/api/v1/employees/me/payslips')
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(aliasRes.status).toBe(200);
      expect(aliasRes.body.some((p: any) => p.id === payslipAId)).toBe(true);

      // Verify detailed payslip items
      const detailRes = await request(app)
        .get(`/api/v1/payroll/payslips/${payslipAId}`)
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.items).toBeDefined();
      expect(detailRes.body.items.length).toBeGreaterThan(0);
    });
  });

  // =========================================================================
  // WORKFLOW 2: LEARNING (HR_LND -> ENROLL/ASSIGN -> EMPLOYEE SEES & EVALUATES)
  // =========================================================================
  describe('2.2 Learning Workflow', () => {
    let categoryId: number;
    let trainingId: number;
    let planId: number;
    let sessionId: number;

    it('1. HR_LND creates a training course', async () => {
      const catRes = await request(app)
        .post('/api/v1/lnd/categories')
        .set('Authorization', `Bearer ${hrLndToken}`)
        .send({
          name: `Engineering Best Practices_${Date.now()}`,
          description: 'Technical excellence and system reliability',
        });
      expect(catRes.status).toBe(201);
      categoryId = catRes.body.id;

      const courseRes = await request(app)
        .post('/api/v1/lnd/trainings')
        .set('Authorization', `Bearer ${hrLndToken}`)
        .send({
          title: `Fullstack Cloud Native Arch_${Date.now()}`,
          description: 'Hands-on training on microservices and Kubernetes',
          categoryId,
          type: 'INTERNAL',
          capacity: 30,
        });
      expect(courseRes.status).toBe(201);
      trainingId = courseRes.body.id;
    });

    it('2. HR_LND creates a training plan', async () => {
      const res = await request(app)
        .post('/api/v1/lnd/plans')
        .set('Authorization', `Bearer ${hrLndToken}`)
        .send({
          trainingId,
          identifiedNeed: 'Cloud native and microservices migration',
          objective: 'Upskill engineers to develop scalable distributed services',
          budget: 15000,
          plannedDate: '2026-12-01T00:00:00.000Z',
        });
      expect(res.status).toBe(201);
      planId = res.body.id;
    });

    it('3. HR_LND assigns the employee to the training', async () => {
      const res = await request(app)
        .post(`/api/v1/lnd/trainings/${trainingId}/assignments`)
        .set('Authorization', `Bearer ${hrLndToken}`)
        .send({
          employeeIds: [employeeAId],
        });
      expect(res.status).toBe(201);
    });

    it('4-5. Log in as employee and verify assigned course appears in My Learning', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/learning')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const assigned = res.body.data.assignedTrainings;
      expect(assigned.some((a: any) => a.trainingId === trainingId)).toBe(true);
    });

    it('6. Update training attendance or completion through authorized workflow', async () => {
      // HR_LND creates session
      const sessionRes = await request(app)
        .post(`/api/v1/lnd/trainings/${trainingId}/sessions`)
        .set('Authorization', `Bearer ${hrLndToken}`)
        .send({
          title: 'Session 1: Container Orchestration',
          date: '2026-12-01T09:00:00.000Z',
          location: 'Training Room A',
        });
      expect(sessionRes.status).toBe(201);
      sessionId = sessionRes.body.id;

      // HR marks attendance as ATTENDED
      const attRes = await request(app)
        .post(`/api/v1/lnd/sessions/${sessionId}/attendance`)
        .set('Authorization', `Bearer ${hrLndToken}`)
        .send({
          employeeId: employeeAId,
          status: 'ATTENDED',
        });
      expect(attRes.status).toBe(200);
    });

    it('7. Employee sees updated attendance status and submits course evaluation', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/learning')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      const trainingRecord = res.body.data.assignedTrainings.find((a: any) => a.trainingId === trainingId);
      expect(trainingRecord).toBeDefined();

      // Submit course evaluation
      const evalRes = await request(app)
        .post(`/api/v1/employees/me/trainings/${trainingId}/evaluation`)
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          rating: 5,
          feedback: 'Excellent interactive sessions and clear real-world examples.',
          comments: 'Highly recommended for next year.',
        });
      expect(evalRes.status).toBe(201);
    });
  });

  // =========================================================================
  // WORKFLOW 3: PERFORMANCE (HR_PERF -> GOALS -> SELF-ASSESS -> FINALIZE)
  // =========================================================================
  describe('2.3 Performance Workflow', () => {
    let cycleId: number;
    let goalId: number;
    let reviewId: number;

    it('1. HR_PERFORMANCE creates a performance cycle', async () => {
      const res = await request(app)
        .post('/api/v1/performance/cycles')
        .set('Authorization', `Bearer ${hrPerfToken}`)
        .send({
          name: `FY2026 Annual Evaluation_${Date.now()}`,
          startDate: '2026-01-01T00:00:00.000Z',
          endDate: '2026-12-31T23:59:59.000Z',
        });

      expect(res.status).toBe(201);
      cycleId = res.body.id;
    });

    it('2. HR assigns goals to the employee', async () => {
      const res = await request(app)
        .post('/api/v1/performance/goals')
        .set('Authorization', `Bearer ${hrPerfToken}`)
        .send({
          employeeId: employeeAId,
          cycleId,
          title: 'Implement Resilient ESS Architecture',
          description: 'Achieve 99.9% uptime and zero security regression',
          weight: 50,
          dueDate: '2026-12-15T00:00:00.000Z',
        });

      expect(res.status).toBe(201);
      goalId = res.body.id;
    });

    it('3-4. Employee logs in and verifies the goals appear', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/goals')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.some((g: any) => g.id === goalId)).toBe(true);

      const summaryRes = await request(app)
        .get('/api/v1/employees/me/performance')
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(summaryRes.status).toBe(200);
      expect(summaryRes.body.data.goals.some((g: any) => g.id === goalId)).toBe(true);
    });

    it('5. Complete the supported self-assessment workflow', async () => {
      const res = await request(app)
        .post('/api/v1/employees/me/self-assessments')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          cycleId,
          employeeFeedback: 'Exceeded all targets, automated CI pipeline, and delivered all ESS integration points.',
        });

      expect([200, 201]).toContain(res.status);
      expect(res.body.success).toBe(true);
      reviewId = res.body.data.id;
    });

    it('6. Authorized reviewer evaluates and finalizes the review', async () => {
      // Reviewer evaluates review
      const evalRes = await request(app)
        .post(`/api/v1/performance/reviews/${reviewId}/evaluate`)
        .set('Authorization', `Bearer ${hrPerfToken}`)
        .send({
          ratings: [
            {
              goalId,
              rating: 5,
              comment: 'Outstanding achievement and exemplary code quality',
            },
          ],
          managerFeedback: 'Alice has demonstrated extraordinary leadership and technical expertise.',
        });
      expect(evalRes.status).toBe(200);

      // Finalize review
      const finalizeRes = await request(app)
        .post(`/api/v1/performance/reviews/${reviewId}/finalize`)
        .set('Authorization', `Bearer ${hrPerfToken}`);
      expect(finalizeRes.status).toBe(200);
      expect(finalizeRes.body.status).toBe('FINALIZED');
    });

    it('7. Employee sees finalized review details and acknowledges review', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/performance')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.currentReview.status).toBe('FINALIZED');
      expect(res.body.data.currentReview.overallScore).toBe(5);
      expect(res.body.data.currentReview.managerFeedback).toContain('Alice has demonstrated extraordinary');

      // Acknowledge review
      const ackRes = await request(app)
        .post(`/api/v1/employees/me/reviews/${reviewId}/acknowledge`)
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(ackRes.status).toBe(200);
      expect(ackRes.body.data.acknowledgedAt).toBeDefined();
    });
  });

  // =========================================================================
  // WORKFLOW 4: ATTENDANCE AND LEAVE
  // =========================================================================
  describe('2.4 Attendance and Leave Workflow', () => {
    let leaveTypeId: number;
    let leaveRequestId: number;

    beforeAll(async () => {
      const lt = await prisma.leaveType.create({
        data: {
          name: `Paid Time Off_${Date.now()}`,
          description: 'Standard paid annual leave',
          daysAllowed: 18,
          isPaid: true,
          requiresBalance: true,
        },
      });
      leaveTypeId = lt.id;

      await prisma.leaveBalance.create({
        data: {
          employeeId: employeeAId,
          leaveTypeId,
          year: new Date().getFullYear(),
          balance: 18,
          used: 0,
        },
      });
    });

    it('1. Employee checks in and out', async () => {
      const now = new Date();
      const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

      const inRes = await request(app)
        .post('/api/v1/attendance/check-in')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          date: todayDate,
          time: now.toISOString(),
        });
      expect(inRes.status).toBe(201);
      expect(inRes.body.id).toBeDefined();

      const outRes = await request(app)
        .post('/api/v1/attendance/check-out')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          time: new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
        });
      expect(outRes.status).toBe(200);
      expect(outRes.body.workingMinutes).toBeGreaterThanOrEqual(470);
    });

    it('2. Employee verifies attendance history', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/attendance')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0].employeeId).toBe(employeeAId);
    });

    it('3. Employee submits a leave request', async () => {
      const res = await request(app)
        .post('/api/v1/attendance/leaves')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          leaveTypeId,
          startDate: '2026-12-20T00:00:00.000Z',
          endDate: '2026-12-22T00:00:00.000Z',
          reason: 'Year-end family vacation',
        });

      expect(res.status).toBe(201);
      expect(res.body.employeeId).toBe(employeeAId);
      expect(res.body.status).toBe('SUBMITTED');
      leaveRequestId = res.body.id;
    });

    it('4. Authorized HR user approves the leave request', async () => {
      const res = await request(app)
        .post(`/api/v1/attendance/leaves/${leaveRequestId}/approve`)
        .set('Authorization', `Bearer ${hrAttendanceToken}`)
        .send({ status: 'APPROVED' });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('APPROVED');
    });

    it('5. Employee sees updated leave status and updated leave balance', async () => {
      const listRes = await request(app)
        .get('/api/v1/employees/me/leaves')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(listRes.status).toBe(200);
      expect(Array.isArray(listRes.body)).toBe(true);
      const leave = listRes.body.find((l: any) => l.id === leaveRequestId);
      expect(leave).toBeDefined();
      expect(leave.status).toBe('APPROVED');

      const balRes = await request(app)
        .get('/api/v1/employees/me/leaves/balances')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(balRes.status).toBe(200);
      expect(Array.isArray(balRes.body)).toBe(true);
      const bal = balRes.body.find((b: any) => b.leaveTypeId === leaveTypeId);
      expect(bal).toBeDefined();
      expect(bal.used).toBe(3);
      expect(bal.balance - bal.used).toBe(15);
    });
  });

  // =========================================================================
  // WORKFLOW 5: NOTIFICATIONS
  // =========================================================================
  describe('2.5 Notifications Workflow', () => {
    let notificationId: number;

    it('1-2. Real HRMS event triggers notification delivered to correct employee', async () => {
      // The leave approval in previous step automatically dispatched a notification to Alice
      const res = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);

      const notif = res.body.find((n: any) => n.recipientId === userAId && n.title.includes('Leave Approved'));
      expect(notif).toBeDefined();
      notificationId = notif.id;
    });

    it('3. Verify unread count and read status', async () => {
      // Unread count
      const unreadBefore = await request(app)
        .get('/api/v1/notifications/unread')
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(unreadBefore.status).toBe(200);
      const initialUnread = unreadBefore.body.count;
      expect(initialUnread).toBeGreaterThan(0);

      // Mark single notification as read
      const markRes = await request(app)
        .post(`/api/v1/notifications/${notificationId}/read`)
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(markRes.status).toBe(200);

      // Unread count decremented
      const unreadAfter = await request(app)
        .get('/api/v1/notifications/unread')
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(unreadAfter.status).toBe(200);
      expect(unreadAfter.body.count).toBe(initialUnread - 1);
    });
  });

  // =========================================================================
  // 3. SECURITY & DATA ISOLATION TESTING (Employee A vs Employee B)
  // =========================================================================
  describe('3. Security & Multi-Account Isolation Testing', () => {
    it('Employee A CANNOT see Employee B payslips (403 Forbidden)', async () => {
      const res = await request(app)
        .get(`/api/v1/payroll/employees/${employeeBId}/payslips`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/insufficient permissions/i);
    });

    it('Employee A CANNOT see Employee B performance reviews or submit reviews for B', async () => {
      const res = await request(app)
        .post('/api/v1/employees/me/self-assessments')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          reviewId: 99999, // non-owned review ID
          employeeFeedback: 'Tampered review submission',
        });

      expect([403, 404]).toContain(res.status);
    });

    it('Employee A CANNOT see Employee B learning assignments', async () => {
      const resA = await request(app)
        .get('/api/v1/employees/me/learning')
        .set('Authorization', `Bearer ${employeeAToken}`);

      const resB = await request(app)
        .get('/api/v1/employees/me/learning')
        .set('Authorization', `Bearer ${employeeBToken}`);

      expect(resA.status).toBe(200);
      expect(resB.status).toBe(200);

      // Employee A has assigned training, Employee B has 0 assigned
      expect(resA.body.data.assignedTrainings.length).toBeGreaterThan(0);
      expect(resB.body.data.assignedTrainings.length).toBe(0);
    });

    it('Employee A CANNOT see Employee B attendance or leave records', async () => {
      // Querying with tampered query parameter
      const res = await request(app)
        .get(`/api/v1/attendance?employeeId=${employeeBId}`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      // Backend forces scope strictly to authenticated employee
      for (const record of res.body) {
        expect(record.employeeId).toBe(employeeAId);
        expect(record.employeeId).not.toBe(employeeBId);
      }
    });

    it('Employee A CANNOT change employee ID in API request to check in or submit leave for Employee B', async () => {
      // Tampering check-in body
      const checkInRes = await request(app)
        .post('/api/v1/attendance/check-in')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          employeeId: employeeBId,
          date: new Date().toISOString(),
          time: new Date().toISOString(),
        });
      expect(checkInRes.status).toBe(403);
      expect(checkInRes.body.error).toContain('Forbidden');

      // Tampering leave body
      const leaveRes = await request(app)
        .post('/api/v1/attendance/leaves')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          employeeId: employeeBId,
          leaveTypeId: 1,
          startDate: '2026-12-25T00:00:00.000Z',
          endDate: '2026-12-26T00:00:00.000Z',
          reason: 'Unauthorized leave submission',
        });
      expect(leaveRes.status).toBe(403);
      expect(leaveRes.body.error).toContain('Forbidden');
    });

    it('Employee accounts CANNOT access HR administrative endpoints', async () => {
      // Cannot list all employees
      const empRes = await request(app)
        .get('/api/v1/employees')
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(empRes.status).toBe(403);

      // Cannot create leave types
      const ltRes = await request(app)
        .post('/api/v1/leave/types')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({ name: 'Hacked Leave Type', daysAllowed: 30 });
      expect(ltRes.status).toBe(403);

      // Cannot create performance cycles
      const cycleRes = await request(app)
        .post('/api/v1/performance/cycles')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({ name: 'Hacked Cycle' });
      expect(cycleRes.status).toBe(403);

      // Cannot create training categories
      const lndRes = await request(app)
        .post('/api/v1/lnd/categories')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({ name: 'Hacked Category' });
      expect(lndRes.status).toBe(403);
    });

    it('HR_PAYROLL access is restricted to authorized roles (EMPLOYEE forbidden)', async () => {
      // Employee cannot create payroll periods
      const createRes = await request(app)
        .post('/api/v1/payroll/periods')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({ name: 'Hacked Period' });
      expect(createRes.status).toBe(403);

      // Employee cannot calculate payroll
      const calcRes = await request(app)
        .post('/api/v1/payroll/periods/1/calculate')
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(calcRes.status).toBe(403);

      // Employee cannot lock payroll
      const lockRes = await request(app)
        .post('/api/v1/payroll/periods/1/lock')
        .set('Authorization', `Bearer ${employeeAToken}`);
      expect(lockRes.status).toBe(403);
    });

    it('Employee dashboard summary returns real, non-mock data strictly for Employee A', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/dashboard')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      const data = res.body.data;

      expect(data.employee.id).toBe(employeeAId);
      expect(data.employee.firstName).toBe('Alice');
      expect(data.latestPayslip).toBeDefined();
      expect(data.latestPayslip.netSalary).toBe(5000);
      expect(data.latestPayslip.periodStatus).toBe('LOCKED');
      expect(data.attendance.todayStatus).toBe('PRESENT');
      expect(data.leaveBalances.length).toBeGreaterThan(0);
      expect(data.performance.reviewStatus).toBe('FINALIZED');
      expect(data.performance.score).toBe(5);
    });
  });
});
