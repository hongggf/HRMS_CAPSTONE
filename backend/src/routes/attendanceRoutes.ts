import { Router } from 'express';
import { requireAuth, requirePermission } from '../middlewares/auth';
import { prisma } from '../config/db';
import { getLinkedEmployeeForUser } from '../controllers/employeeController';
import {
  createShift,
  getShifts,
  assignShift,
  getEmployeeShifts,
  checkIn,
  checkOut,
  updateAttendance,
  getAttendances,
  getTodayAttendance,
  getHolidays,
  createHoliday,
  deleteHoliday,
  generateTimesheet,
  getTimesheets,
} from '../controllers/attendanceController';
import {
  createLeaveRequest,
  approveLeaveRequest,
  getLeaveRequests,
  getLeaveTypes,
  createLeaveType,
  updateLeaveType,
  getLeaveBalances,
  cancelLeaveRequest,
} from '../controllers/leaveController';
import {
  createOvertimeRequest,
  approveOvertimeRequest,
  getOvertimeRequests,
} from '../controllers/overtimeController';

const router = Router();
router.use(requireAuth);

// Middleware helpers for employee self-service vs HR administration
const allowAttendanceCreateOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (user.permissions.includes('ATTENDANCE_CREATE')) return next();

  const linkedEmp = await getLinkedEmployeeForUser(user);
  if (!linkedEmp) return res.status(403).json({ error: 'Forbidden: Insufficient permission' });

  if (req.body.employeeId && req.body.employeeId !== linkedEmp.id) {
    return res.status(403).json({ error: 'Forbidden: You can only check in for yourself' });
  }
  if (!req.body.employeeId) {
    req.body.employeeId = linkedEmp.id;
  }
  next();
};

const allowAttendanceUpdateOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (user.permissions.includes('ATTENDANCE_UPDATE')) return next();

  const linkedEmp = await getLinkedEmployeeForUser(user);
  if (!linkedEmp) return res.status(403).json({ error: 'Forbidden: Insufficient permission' });

  if (req.body.employeeId && req.body.employeeId !== linkedEmp.id) {
    return res.status(403).json({ error: 'Forbidden: You can only check out for yourself' });
  }
  if (!req.body.employeeId) {
    req.body.employeeId = linkedEmp.id;
  }
  if (req.params.id) {
    const record = await prisma.attendance.findUnique({ where: { id: parseInt(req.params.id) } });
    if (record && record.employeeId !== linkedEmp.id) {
      return res.status(403).json({ error: 'Forbidden: You cannot check out for another employee' });
    }
  }
  next();
};

const allowAttendanceReadOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  const hasHR = user.permissions.some((p: string) =>
    ['ATTENDANCE_CREATE', 'ATTENDANCE_UPDATE', 'TIMESHEET_READ'].includes(p),
  );
  if (hasHR) return next();

  const linkedEmp = await getLinkedEmployeeForUser(user);
  if (!linkedEmp) return res.status(403).json({ error: 'Forbidden: Insufficient permission' });

  req.query.employeeId = String(linkedEmp.id);
  next();
};

const allowTimesheetReadOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (user.permissions.includes('TIMESHEET_READ')) return next();

  const linkedEmp = await getLinkedEmployeeForUser(user);
  if (!linkedEmp) return res.status(403).json({ error: 'Forbidden: Insufficient permission' });

  req.query.employeeId = String(linkedEmp.id);
  next();
};

const allowShiftAssignmentsOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  const hasHR = user.permissions.some((p: string) =>
    ['SHIFT_CREATE', 'ATTENDANCE_CREATE', 'ATTENDANCE_UPDATE'].includes(p),
  );
  if (hasHR) return next();

  const linkedEmp = await getLinkedEmployeeForUser(user);
  if (!linkedEmp) return res.status(403).json({ error: 'Forbidden: Insufficient permission' });

  req.query.employeeId = String(linkedEmp.id);
  next();
};

const allowLeaveCreateOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (user.permissions.includes('LEAVE_CREATE')) return next();

  const linkedEmp = await getLinkedEmployeeForUser(user);
  if (!linkedEmp) return res.status(403).json({ error: 'Forbidden: Insufficient permission' });

  if (req.body.employeeId && req.body.employeeId !== linkedEmp.id) {
    return res.status(403).json({ error: 'Forbidden: Cannot submit leave for another employee' });
  }
  if (!req.body.employeeId) {
    req.body.employeeId = linkedEmp.id;
  }
  next();
};

const allowLeaveReadOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  const hasHR = user.permissions.some((p: string) =>
    ['LEAVE_CREATE', 'LEAVE_UPDATE'].includes(p),
  );
  if (hasHR) return next();

  const linkedEmp = await getLinkedEmployeeForUser(user);
  if (!linkedEmp) return res.status(403).json({ error: 'Forbidden: Insufficient permission' });

  req.query.employeeId = String(linkedEmp.id);
  next();
};

const allowOvertimeCreateOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (user.permissions.includes('OVERTIME_CREATE')) return next();

  const linkedEmp = await getLinkedEmployeeForUser(user);
  if (!linkedEmp) return res.status(403).json({ error: 'Forbidden: Insufficient permission' });

  if (req.body.employeeId && req.body.employeeId !== linkedEmp.id) {
    return res.status(403).json({ error: 'Forbidden: Cannot submit overtime for another employee' });
  }
  if (!req.body.employeeId) {
    req.body.employeeId = linkedEmp.id;
  }
  next();
};

const allowOvertimeReadOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  const hasHR = user.permissions.some((p: string) =>
    ['OVERTIME_CREATE', 'OVERTIME_UPDATE'].includes(p),
  );
  if (hasHR) return next();

  const linkedEmp = await getLinkedEmployeeForUser(user);
  if (!linkedEmp) return res.status(403).json({ error: 'Forbidden: Insufficient permission' });

  req.query.employeeId = String(linkedEmp.id);
  next();
};

// Shifts
router.post(['/shifts', '/attendance/shifts'], requirePermission(['SHIFT_CREATE']), createShift);
router.get(['/shifts', '/attendance/shifts'], requireAuth, getShifts);
router.post(['/shifts/assign', '/attendance/shifts/assign'], requirePermission(['SHIFT_CREATE']), assignShift);
router.get(['/shifts/assignments', '/attendance/shifts/assignments'], allowShiftAssignmentsOrSelf, getEmployeeShifts);

// Attendance
router.post('/attendance/check-in', allowAttendanceCreateOrSelf, checkIn);
router.post('/check-in', allowAttendanceCreateOrSelf, checkIn);
router.post('/attendance/:id/check-out', allowAttendanceUpdateOrSelf, checkOut);
router.post('/attendance/check-out', allowAttendanceUpdateOrSelf, checkOut);
router.post('/check-out', allowAttendanceUpdateOrSelf, checkOut);
router.put('/attendance/:id', requirePermission(['ATTENDANCE_UPDATE']), updateAttendance);
router.get(['/attendance', '/attendance/records'], allowAttendanceReadOrSelf, getAttendances);
router.get('/attendance/today/:employeeId', requireAuth, getTodayAttendance);

// Holidays
router.get(['/holidays', '/attendance/holidays'], requireAuth, getHolidays);
router.post(['/holidays', '/attendance/holidays'], requirePermission(['SHIFT_CREATE', 'ATTENDANCE_CREATE']), createHoliday);
router.delete(['/holidays/:id', '/attendance/holidays/:id'], requirePermission(['SHIFT_CREATE', 'ATTENDANCE_UPDATE']), deleteHoliday);

// Leave
router.post(['/leave', '/leaves', '/attendance/leave', '/attendance/leaves'], allowLeaveCreateOrSelf, createLeaveRequest);
router.get(['/leave', '/leaves', '/attendance/leave', '/attendance/leaves'], allowLeaveReadOrSelf, getLeaveRequests);
router.post(['/leaves/:id/cancel', '/leave/:id/cancel', '/attendance/leaves/:id/cancel', '/attendance/leave/:id/cancel'], cancelLeaveRequest);
router.put(['/leaves/:id/cancel', '/leave/:id/cancel', '/attendance/leaves/:id/cancel', '/attendance/leave/:id/cancel'], cancelLeaveRequest);
router.put(['/leave/:id/status', '/attendance/leave/:id/status'], requirePermission(['LEAVE_UPDATE']), approveLeaveRequest);
router.post(['/leaves/:id/approve', '/leave/:id/approve', '/attendance/leaves/:id/approve', '/attendance/leave/:id/approve'], requirePermission(['LEAVE_UPDATE']), approveLeaveRequest);
router.get(['/leave/types', '/leave-types', '/attendance/leave/types', '/attendance/leave-types'], requireAuth, getLeaveTypes);
router.post(['/leave/types', '/leave-types', '/attendance/leave/types', '/attendance/leave-types'], requirePermission(['LEAVE_CREATE', 'ATTENDANCE_CREATE']), createLeaveType);
router.put(['/leave/types/:id', '/leave-types/:id', '/attendance/leave/types/:id', '/attendance/leave-types/:id'], requirePermission(['LEAVE_UPDATE', 'ATTENDANCE_UPDATE']), updateLeaveType);
router.get(['/leave/balances', '/leaves/balances', '/attendance/leave/balances', '/attendance/leaves/balances'], allowLeaveReadOrSelf, getLeaveBalances);

// Overtime
router.post(['/overtime', '/attendance/overtime'], allowOvertimeCreateOrSelf, createOvertimeRequest);
router.get(['/overtime', '/attendance/overtime'], allowOvertimeReadOrSelf, getOvertimeRequests);
router.put(['/overtime/:id/status', '/attendance/overtime/:id/status'], requirePermission(['OVERTIME_UPDATE']), approveOvertimeRequest);
router.post(['/overtime/:id/approve', '/attendance/overtime/:id/approve'], requirePermission(['OVERTIME_UPDATE']), approveOvertimeRequest);

// Timesheets
router.post(['/timesheets/generate', '/attendance/timesheets/generate'], requirePermission(['TIMESHEET_READ']), generateTimesheet);
router.get(['/timesheets', '/attendance/timesheets'], allowTimesheetReadOrSelf, getTimesheets);

export default router;
