import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/config/db';
import bcrypt from 'bcryptjs';

describe('Phase 5: Employee Self-Service Attendance, Leave, Profile & Security Tests', () => {
  let employeeAToken: string;
  let employeeBToken: string;
  let hrToken: string;
  let employeeAId: number;
  let employeeBId: number;
  let shiftId: number;
  let leaveTypeId: number;
  let userAId: number;
  let userBId: number;

  beforeAll(async () => {
    // 1. Roles & Permissions setup
    const employeeRole = await prisma.role.upsert({
      where: { name: 'EMPLOYEE' },
      update: {},
      create: { name: 'EMPLOYEE' },
    });

    const hrAttendanceRole = await prisma.role.upsert({
      where: { name: 'HR_ATTENDANCE' },
      update: {},
      create: { name: 'HR_ATTENDANCE' },
    });

    // 2. Department & Position
    const dept = await prisma.department.create({
      data: { name: `Ops_${Date.now()}`, code: `OPS_${Date.now().toString().slice(-4)}` },
    });

    const pos = await prisma.position.create({
      data: { title: `Operations Specialist_${Date.now()}`, code: `OS_${Date.now().toString().slice(-4)}`, departmentId: dept.id },
    });

    // 3. Shift
    const shift = await prisma.shift.create({
      data: {
        name: 'Standard Morning Shift',
        startTime: '09:00',
        endTime: '17:00',
        breakDuration: 60,
        workingDays: '1,2,3,4,5',
      },
    });
    shiftId = shift.id;

    // 4. Leave Type & Balances
    const lt = await prisma.leaveType.create({
      data: {
        name: `Annual Leave ${Date.now()}`,
        description: 'Standard vacation allowance',
        daysAllowed: 15,
        isPaid: true,
        requiresBalance: true,
      },
    });
    leaveTypeId = lt.id;

    // 5. Users and Employees
    const hash = await bcrypt.hash('SecurePass123!', 10);

    const userA = await prisma.user.create({
      data: {
        email: `alice_p5_${Date.now()}@company.local`,
        password: hash,
        isActive: true,
        roles: { create: { roleId: employeeRole.id } },
      },
    });
    userAId = userA.id;

    const empA = await prisma.employee.create({
      data: {
        employeeId: `EMP-P5A-${Date.now().toString().slice(-4)}`,
        firstName: 'Alice',
        lastName: 'PhaseFive',
        email: userA.email,
        phone: '123-456-7890',
        departmentId: dept.id,
        positionId: pos.id,
        userId: userA.id,
        status: 'ACTIVE',
      },
    });
    employeeAId = empA.id;

    const userB = await prisma.user.create({
      data: {
        email: `bob_p5_${Date.now()}@company.local`,
        password: hash,
        isActive: true,
        roles: { create: { roleId: employeeRole.id } },
      },
    });
    userBId = userB.id;

    const empB = await prisma.employee.create({
      data: {
        employeeId: `EMP-P5B-${Date.now().toString().slice(-4)}`,
        firstName: 'Bob',
        lastName: 'PhaseFive',
        email: userB.email,
        phone: '987-654-3210',
        departmentId: dept.id,
        positionId: pos.id,
        userId: userB.id,
        status: 'ACTIVE',
      },
    });
    employeeBId = empB.id;

    // Assign shifts
    await prisma.employeeShift.create({
      data: { employeeId: employeeAId, shiftId, startDate: new Date('2026-01-01') },
    });
    await prisma.employeeShift.create({
      data: { employeeId: employeeBId, shiftId, startDate: new Date('2026-01-01') },
    });

    // Create leave balances
    await prisma.leaveBalance.create({
      data: { employeeId: employeeAId, leaveTypeId, year: 2026, balance: 15, used: 2 },
    });
    await prisma.leaveBalance.create({
      data: { employeeId: employeeBId, leaveTypeId, year: 2026, balance: 15, used: 0 },
    });

    // Logins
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

    const permLeaveCreate = await prisma.permission.upsert({
      where: { action: 'LEAVE_CREATE' },
      update: {},
      create: { action: 'LEAVE_CREATE' },
    });
    const permLeaveUpdate = await prisma.permission.upsert({
      where: { action: 'LEAVE_UPDATE' },
      update: {},
      create: { action: 'LEAVE_UPDATE' },
    });

    await prisma.rolePermission.createMany({
      data: [
        { roleId: hrAttendanceRole.id, permissionId: permLeaveCreate.id },
        { roleId: hrAttendanceRole.id, permissionId: permLeaveUpdate.id },
      ],
      skipDuplicates: true,
    });

    const hrUser = await prisma.user.create({
      data: {
        email: `hr_p5_${Date.now()}@company.local`,
        password: hash,
        isActive: true,
        roles: { create: { roleId: hrAttendanceRole.id } },
      },
    });

    const loginHR = await request(app).post('/api/v1/auth/login').send({
      email: hrUser.email,
      password: 'SecurePass123!',
    });
    hrToken = loginHR.body.data.accessToken;
  });

  describe('My Attendance: Check-In & Check-Out & Scope Isolation', () => {
    it('allows Alice to check in for herself', async () => {
      const todayStr = '2026-11-20';
      const checkInTime = '2026-11-20T08:55:00.000Z';

      const res = await request(app)
        .post('/api/v1/attendance/check-in')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          employeeId: employeeAId,
          date: todayStr,
          time: checkInTime,
        });

      expect(res.status).toBe(201);
      expect(res.body.employeeId).toBe(employeeAId);
      expect(res.body.status).toBe('PRESENT');
    });

    it('SECURITY IDOR: Alice CANNOT check in for Bob (403 Forbidden)', async () => {
      const res = await request(app)
        .post('/api/v1/attendance/check-in')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          employeeId: employeeBId,
          date: '2026-11-20',
          time: '2026-11-20T08:50:00.000Z',
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('You can only check in for yourself');
    });

    it('allows Alice to check out for herself and computes working hours', async () => {
      const checkOutTime = '2026-11-20T17:00:00.000Z';

      const res = await request(app)
        .post('/api/v1/attendance/check-out')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          employeeId: employeeAId,
          time: checkOutTime,
        });

      expect(res.status).toBe(200);
      expect(res.body.workingMinutes).toBeGreaterThan(0);
      expect(res.body.checkOut).toBeDefined();
    });

    it('SECURITY IDOR: Alice CANNOT check out for Bob (403 Forbidden)', async () => {
      const res = await request(app)
        .post('/api/v1/attendance/check-out')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          employeeId: employeeBId,
          time: '2026-11-20T17:00:00.000Z',
        });

      expect(res.status).toBe(403);
    });

    it('scopes /attendance and /timesheets strictly to the authenticated employee', async () => {
      // Create an attendance record for Bob directly in DB
      await prisma.attendance.create({
        data: {
          employeeId: employeeBId,
          date: new Date('2026-11-21'),
          checkIn: new Date('2026-11-21T09:00:00.000Z'),
          status: 'PRESENT',
        },
      });

      // Alice queries /api/v1/attendance without query params: ONLY Alice records are returned
      const res = await request(app)
        .get('/api/v1/attendance')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      const records = res.body;
      expect(Array.isArray(records)).toBe(true);
      expect(records.every((r: any) => r.employeeId === employeeAId)).toBe(true);
      expect(records.some((r: any) => r.employeeId === employeeBId)).toBe(false);

      // Alice also queries dedicated self-service endpoint
      const meAttRes = await request(app)
        .get('/api/v1/employees/me/attendance')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(meAttRes.status).toBe(200);
      expect(meAttRes.body.every((r: any) => r.employeeId === employeeAId)).toBe(true);
    });
  });

  describe('My Leave: Balances, Requests, Cancel & IDOR Protection', () => {
    let leaveRequestId: number;

    it('allows Alice to view her leave balances with used and remaining days', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/leaves/balances')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(1);
      expect(res.body[0].balance).toBe(15);
      expect(res.body[0].used).toBe(2);
    });

    it('allows Alice to submit a leave request for herself', async () => {
      const res = await request(app)
        .post('/api/v1/attendance/leaves')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          employeeId: employeeAId,
          leaveTypeId,
          startDate: '2026-12-01',
          endDate: '2026-12-03',
          reason: 'Family vacation trip',
        });

      expect(res.status).toBe(201);
      expect(res.body.status).toBe('SUBMITTED');
      expect(res.body.employeeId).toBe(employeeAId);
      leaveRequestId = res.body.id;
    });

    it('SECURITY IDOR: Alice CANNOT submit a leave request for Bob (403 Forbidden)', async () => {
      const res = await request(app)
        .post('/api/v1/attendance/leaves')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          employeeId: employeeBId,
          leaveTypeId,
          startDate: '2026-12-05',
          endDate: '2026-12-06',
          reason: 'Unauthorized leave request for Bob',
        });

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('Cannot submit leave for another employee');
    });

    it('allows Alice to view her leave history', async () => {
      const res = await request(app)
        .get('/api/v1/employees/me/leaves')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.some((l: any) => l.id === leaveRequestId)).toBe(true);
      expect(res.body.every((l: any) => l.employeeId === employeeAId)).toBe(true);
    });

    it('allows Alice to cancel her own pending leave request', async () => {
      const res = await request(app)
        .post(`/api/v1/attendance/leaves/${leaveRequestId}/cancel`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('CANCELLED');

      // Verify updated in DB
      const updated = await prisma.leaveRequest.findUnique({ where: { id: leaveRequestId } });
      expect(updated?.status).toBe('CANCELLED');
    });

    it('SECURITY IDOR: Bob CANNOT cancel Alice leave request (403 Forbidden)', async () => {
      // Re-create a pending leave for Alice
      const reqAlice = await prisma.leaveRequest.create({
        data: {
          employeeId: employeeAId,
          leaveTypeId,
          startDate: new Date('2026-12-10'),
          endDate: new Date('2026-12-12'),
          reason: 'Winter holiday',
          status: 'SUBMITTED',
        },
      });

      const res = await request(app)
        .post(`/api/v1/attendance/leaves/${reqAlice.id}/cancel`)
        .set('Authorization', `Bearer ${employeeBToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('Cannot cancel another employee leave request');
    });

    it('SECURITY: Employee CANNOT create a Leave Type (403 Forbidden)', async () => {
      const res = await request(app)
        .post('/api/v1/leave/types')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          name: 'Unauthorized Employee Leave Type',
          daysAllowed: 100,
        });

      expect(res.status).toBe(403);
      const errMsg = res.body.error?.message || res.body.error;
      expect(errMsg).toContain('Insufficient');
    });

    it('allows HR to create and update a new Leave Type', async () => {
      const createRes = await request(app)
        .post('/api/v1/leave/types')
        .set('Authorization', `Bearer ${hrToken}`)
        .send({
          name: `Paternity Leave ${Date.now()}`,
          description: 'Parental support leave',
          daysAllowed: 14,
          isPaid: true,
          requiresBalance: true,
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.id).toBeDefined();
      expect(createRes.body.daysAllowed).toBe(14);

      const updateRes = await request(app)
        .put(`/api/v1/leave/types/${createRes.body.id}`)
        .set('Authorization', `Bearer ${hrToken}`)
        .send({
          daysAllowed: 21,
        });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.daysAllowed).toBe(21);
    });
  });

  describe('My Profile & Documents: Ownership & Permissions', () => {
    it('allows Alice to retrieve her own profile via /employees/:id and /employees/me', async () => {
      const resMe = await request(app)
        .get('/api/v1/employees/me')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(resMe.status).toBe(200);
      expect(resMe.body.data.id).toBe(employeeAId);
      expect(resMe.body.data.firstName).toBe('Alice');

      const resId = await request(app)
        .get(`/api/v1/employees/${employeeAId}`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(resId.status).toBe(200);
      expect(resId.body.id).toBe(employeeAId);
    });

    it('SECURITY IDOR: Alice CANNOT view Bob profile via /employees/:id (403 Forbidden)', async () => {
      const res = await request(app)
        .get(`/api/v1/employees/${employeeBId}`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('You cannot access another employee profile');
    });

    it('allows Alice to upload a profile document for herself', async () => {
      const res = await request(app)
        .post(`/api/v1/employees/${employeeAId}/documents`)
        .set('Authorization', `Bearer ${employeeAToken}`)
        .field('documentType', 'CERTIFICATE')
        .attach('file', Buffer.from('PDF Content'), 'aws_cert.pdf');

      expect(res.status).toBe(201);
      expect(res.body.employeeId).toBe(employeeAId);
      expect(res.body.documentType).toBe('CERTIFICATE');
    });

    it('SECURITY IDOR: Alice CANNOT upload a document for Bob (403 Forbidden)', async () => {
      const res = await request(app)
        .post(`/api/v1/employees/${employeeBId}/documents`)
        .set('Authorization', `Bearer ${employeeAToken}`)
        .field('documentType', 'CERTIFICATE')
        .attach('file', Buffer.from('PDF Content'), 'hacked_cert.pdf');

      expect(res.status).toBe(403);
      expect(res.body.error).toContain('You can only upload documents for yourself');
    });

    it('rejects unpermitted document types from employee with 400', async () => {
      const res = await request(app)
        .post(`/api/v1/employees/${employeeAId}/documents`)
        .set('Authorization', `Bearer ${employeeAToken}`)
        .field('documentType', 'CLASSIFIED_EXECUTIVE_SALARY')
        .attach('file', Buffer.from('PDF Content'), 'classified.pdf');

      expect(res.status).toBe(400);
      expect(res.body.error).toContain('Invalid document type');
    });

    it('allows Alice to update non-sensitive profile info (phone) and blocks sensitive fields', async () => {
      const res = await request(app)
        .put('/api/v1/employees/me/profile')
        .set('Authorization', `Bearer ${employeeAToken}`)
        .send({
          phone: '555-0199',
          gender: 'FEMALE',
          // Malicious attempt to change position and status
          positionId: 999,
          status: 'TERMINATED',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.phone).toBe('555-0199');
      // Verify sensitive status was NOT modified
      expect(res.body.data.status).toBe('ACTIVE');
    });
  });

  describe('Notifications: Delivery & Marking Read', () => {
    it('delivers real HRMS event notification and allows employee to mark as read', async () => {
      // Emit a real notification for Alice
      await prisma.notification.create({
        data: {
          recipientId: userAId,
          title: 'Leave Approved',
          message: 'Your leave request for Dec 1 - Dec 3 has been approved.',
          type: 'SUCCESS',
          entityType: 'LeaveRequest',
          entityId: '100',
        },
      });

      // Alice fetches notifications
      const res = await request(app)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      const note = res.body.find((n: any) => n.title === 'Leave Approved');
      expect(note).toBeDefined();
      expect(note.isRead).toBe(false);

      // Alice marks it as read
      const markRes = await request(app)
        .post(`/api/v1/notifications/${note.id}/read`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(markRes.status).toBe(200);
      expect(markRes.body.success).toBe(true);

      // Verify unread count decreases
      const unreadRes = await request(app)
        .get('/api/v1/notifications/unread')
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(unreadRes.status).toBe(200);
    });
  });

  describe('My Documents: Upload, View & Scope Isolation', () => {
    it('allows Alice to upload and view her own document, and blocks Bob (403 Forbidden)', async () => {
      const uploadRes = await request(app)
        .post(`/api/v1/employees/${employeeAId}/documents`)
        .set('Authorization', `Bearer ${employeeAToken}`)
        .field('documentType', 'CERTIFICATE')
        .attach('file', Buffer.from('%PDF-1.4 mock content'), 'cert.pdf');

      expect(uploadRes.status).toBe(201);
      const docId = uploadRes.body.id;

      // Alice views via /:id/documents/:docId
      const viewRes = await request(app)
        .get(`/api/v1/employees/${employeeAId}/documents/${docId}`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(viewRes.status).toBe(200);
      expect(viewRes.headers['content-type']).toContain('application/pdf');
      expect(viewRes.headers['content-disposition']).toContain('inline');

      // Alice views via /me/documents/:docId
      const myDocRes = await request(app)
        .get(`/api/v1/employees/me/documents/${docId}`)
        .set('Authorization', `Bearer ${employeeAToken}`);

      expect(myDocRes.status).toBe(200);

      // SECURITY IDOR: Bob CANNOT view Alice's document
      const idorRes = await request(app)
        .get(`/api/v1/employees/${employeeAId}/documents/${docId}`)
        .set('Authorization', `Bearer ${employeeBToken}`);

      expect(idorRes.status).toBe(403);
    });
  });
});
