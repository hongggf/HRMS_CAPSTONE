import { Request, Response } from 'express';
import { AttendanceStatus, RequestStatus } from '@prisma/client';
import { prisma } from '../config/db';
import { createLeaveRequestSchema, updateRequestStatusSchema } from '../validators/attendanceValidator';
import { logAudit } from '../services/auditService';
import { notifyUser } from '../services/notificationService';
import { AppError } from '../utils/AppError';
import { ensureLeaveBalancesForEmployee } from './employeeController';
import {
  normalizeUtcDate,
  formatUtcDateKey,
  parseWorkingDays,
  getWorkingDatesInRange,
} from '../utils/attendanceUtils';

export const createLeaveRequest = async (req: Request, res: Response) => {
  try {
    const data = createLeaveRequestSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const startDate = normalizeUtcDate(data.startDate);
    const endDate = normalizeUtcDate(data.endDate);

    if (endDate.getTime() < startDate.getTime()) {
      return res.status(400).json({ error: 'End date cannot be earlier than start date' });
    }

    // Verify employee exists
    const employee = await prisma.employee.findUnique({ where: { id: data.employeeId } });
    if (!employee) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    // Check if leave type exists
    const leaveType = await prisma.leaveType.findUnique({ where: { id: data.leaveTypeId } });
    if (!leaveType) {
      return res.status(404).json({ error: 'Leave type not found' });
    }

    // Check for overlapping leaves for this employee
    const overlapping = await prisma.leaveRequest.findFirst({
      where: {
        employeeId: data.employeeId,
        status: { in: [RequestStatus.SUBMITTED, RequestStatus.APPROVED] },
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
    });

    if (overlapping) {
      return res.status(400).json({ error: 'Overlapping leave request already exists for this period' });
    }

    const request = await prisma.leaveRequest.create({
      data: {
        employeeId: data.employeeId,
        leaveTypeId: data.leaveTypeId,
        startDate,
        endDate,
        reason: data.reason,
        status: RequestStatus.SUBMITTED,
      },
      include: {
        employee: { include: { department: true, position: true } },
        leaveType: true,
      },
    });

    await logAudit('LEAVE_REQUESTED', userId, { leaveRequestId: request.id });

    // If submitted on behalf of employee (e.g. by HR), notify the employee
    if (employee.userId && employee.userId !== userId) {
      await notifyUser(
        employee.userId,
        'Leave Request Submitted',
        `A leave request for ${leaveType.name} (${startDate.toISOString().slice(0, 10)} to ${endDate.toISOString().slice(0, 10)}) has been submitted on your behalf.`,
        'INFO',
        'LeaveRequest',
        String(request.id),
      );
    }

    res.status(201).json(request);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const approveLeaveRequestById = async (id: number, userId: number) => {
  const leaveRequest = await prisma.leaveRequest.findUnique({
    where: { id },
    include: { leaveType: true, employee: true },
  });
  if (!leaveRequest) throw new AppError('Leave request not found', 404);

  // Enforce business rule: Never allow a user to approve their own request
  if (leaveRequest.employee?.userId && leaveRequest.employee.userId === userId) {
    throw new AppError('Cannot approve your own leave request', 403);
  }

  // Approval conflict
  if (leaveRequest.status === 'APPROVED' || leaveRequest.status === 'REJECTED') {
    throw new AppError(`Request has already been ${leaveRequest.status.toLowerCase()}`, 400);
  }

  // Calculate working days requested (excluding non-working weekdays & holidays)
  const [empShift, holidays] = await Promise.all([
    prisma.employeeShift.findUnique({
      where: { employeeId: leaveRequest.employeeId },
      include: { shift: true },
    }),
    prisma.holiday.findMany({
      where: {
        date: {
          gte: normalizeUtcDate(leaveRequest.startDate),
          lte: normalizeUtcDate(leaveRequest.endDate),
        },
      },
    }),
  ]);

  const workingDaysSet = parseWorkingDays(empShift?.shift?.workingDays);
  const holidayKeys = new Set(holidays.map((h) => formatUtcDateKey(h.date)));
  const workingDates = getWorkingDatesInRange(
    leaveRequest.startDate,
    leaveRequest.endDate,
    workingDaysSet,
    holidayKeys,
  );

  const daysRequested = workingDates.length;
  if (daysRequested === 0) {
    throw new AppError('Selected leave range contains no scheduled working days', 400);
  }

  // Ensure balance record exists
  if (leaveRequest.leaveType.requiresBalance) {
    const year = leaveRequest.startDate.getUTCFullYear();
    await ensureLeaveBalancesForEmployee(leaveRequest.employeeId, year);
  }

  // Use transaction to ensure atomic balance deduction and attendance LEAVE marking
  const result = await prisma.$transaction(async (tx) => {
    if (leaveRequest.leaveType.requiresBalance) {
      const year = leaveRequest.startDate.getUTCFullYear();
      const balanceRecord = await tx.leaveBalance.findUnique({
        where: {
          employeeId_leaveTypeId_year: {
            employeeId: leaveRequest.employeeId,
            leaveTypeId: leaveRequest.leaveTypeId,
            year,
          },
        },
      });

      if (!balanceRecord) {
        throw new AppError('No leave balance found for this year', 400);
      }

      const remaining = balanceRecord.balance - balanceRecord.used;
      if (daysRequested > remaining) {
        throw new AppError('Leave balance insufficient', 400);
      }

      await tx.leaveBalance.update({
        where: { id: balanceRecord.id },
        data: { used: balanceRecord.used + daysRequested },
      });
    }

    // Mark Attendance rows as LEAVE for each working day (preserving any existing punch)
    for (const workDate of workingDates) {
      const existingAtt = await tx.attendance.findUnique({
        where: {
          employeeId_date: {
            employeeId: leaveRequest.employeeId,
            date: workDate,
          },
        },
      });
      if (!existingAtt) {
        await tx.attendance.create({
          data: {
            employeeId: leaveRequest.employeeId,
            date: workDate,
            status: AttendanceStatus.LEAVE,
            lateMinutes: 0,
            earlyDeparture: 0,
            workingMinutes: 0,
          },
        });
      } else if (!existingAtt.checkIn) {
        await tx.attendance.update({
          where: { id: existingAtt.id },
          data: { status: AttendanceStatus.LEAVE },
        });
      }
    }

    return await tx.leaveRequest.update({
      where: { id },
      data: { status: RequestStatus.APPROVED, approvedBy: userId },
      include: { employee: true, leaveType: true, approver: true },
    });
  });

  await logAudit('LEAVE_APPROVED', userId, { leaveRequestId: String(id) });
  if (leaveRequest.employee?.userId) {
    await notifyUser(
      leaveRequest.employee.userId,
      'Leave Approved',
      `Your leave request for ${leaveRequest.leaveType.name} (${leaveRequest.startDate.toISOString().slice(0, 10)} to ${leaveRequest.endDate.toISOString().slice(0, 10)}) has been approved.`,
      'SUCCESS',
      'LeaveRequest',
      String(id),
    );
  }
  return result;
};

export const approveLeaveRequest = async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { status } = updateRequestStatusSchema.parse(req.body);
    const userId = (req as any).user!.id;

    if (status === 'APPROVED') {
      const result = await approveLeaveRequestById(id, userId);
      return res.json(result);
    }

    const leaveRequest = await prisma.leaveRequest.findUnique({
      where: { id },
      include: { leaveType: true, employee: true },
    });
    if (!leaveRequest) return res.status(404).json({ error: 'Not found' });

    if (leaveRequest.employee?.userId && leaveRequest.employee.userId === userId) {
      return res.status(403).json({ error: 'Cannot approve your own leave request' });
    }
    if (leaveRequest.status === 'APPROVED' || leaveRequest.status === 'REJECTED') {
      return res.status(400).json({ error: `Request has already been ${leaveRequest.status.toLowerCase()}` });
    }

    const updated = await prisma.leaveRequest.update({
      where: { id },
      data: { status: status as RequestStatus },
      include: { employee: true, leaveType: true },
    });
    if (updated.employee?.userId) {
      await notifyUser(
        updated.employee.userId,
        `Leave ${status}`,
        `Your leave request for ${updated.leaveType.name} (${updated.startDate.toISOString().slice(0, 10)} to ${updated.endDate.toISOString().slice(0, 10)}) has been ${status.toLowerCase()}${req.body.reason ? `: ${req.body.reason}` : '.'}`,
        status === 'REJECTED' ? 'ALERT' : 'INFO',
        'LeaveRequest',
        String(updated.id),
      );
    }
    return res.json(updated);
  } catch (error: any) {
    res.status(error?.statusCode || 400).json({ error: error.message });
  }
};

export const getLeaveRequests = async (req: Request, res: Response) => {
  try {
    const { employeeId, status, leaveTypeId, startDate, endDate } = req.query;
    const where: any = {};

    if (employeeId) where.employeeId = parseInt(employeeId as string);
    if (status) where.status = status as RequestStatus;
    if (leaveTypeId) where.leaveTypeId = parseInt(leaveTypeId as string);
    if (startDate) where.startDate = { gte: new Date(startDate as string) };
    if (endDate) where.endDate = { lte: new Date(endDate as string) };

    const requests = await prisma.leaveRequest.findMany({
      where,
      include: {
        employee: { include: { department: true, position: true } },
        leaveType: true,
        approver: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(requests);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getLeaveTypes = async (_req: Request, res: Response) => {
  try {
    const leaveTypes = await prisma.leaveType.findMany({
      orderBy: { id: 'asc' },
    });
    res.json(leaveTypes);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const createLeaveType = async (req: Request, res: Response) => {
  try {
    const { name, description, daysAllowed, isPaid, requiresBalance } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Leave type name is required' });
    }

    const existing = await prisma.leaveType.findUnique({
      where: { name: name.trim() },
    });
    if (existing) {
      return res.status(400).json({ error: 'A leave type with this name already exists' });
    }

    const leaveType = await prisma.leaveType.create({
      data: {
        name: name.trim(),
        description: description && typeof description === 'string' ? description.trim() : null,
        daysAllowed: typeof daysAllowed === 'number' ? Math.max(0, daysAllowed) : 0,
        isPaid: isPaid !== undefined ? Boolean(isPaid) : true,
        requiresBalance: requiresBalance !== undefined ? Boolean(requiresBalance) : true,
      },
    });

    // Auto-provision initial leave balance for all active employees for current year
    const activeEmployees = await prisma.employee.findMany({ select: { id: true } });
    const currentYear = new Date().getFullYear();
    for (const emp of activeEmployees) {
      await prisma.leaveBalance.upsert({
        where: {
          employeeId_leaveTypeId_year: {
            employeeId: emp.id,
            leaveTypeId: leaveType.id,
            year: currentYear,
          },
        },
        update: {},
        create: {
          employeeId: emp.id,
          leaveTypeId: leaveType.id,
          year: currentYear,
          balance: leaveType.daysAllowed,
          used: 0,
        },
      });
    }

    const userId = (req as any).user?.id;
    if (userId) {
      await logAudit('LEAVE_TYPE_CREATED', userId, { leaveTypeId: leaveType.id, name: leaveType.name });
    }

    res.status(201).json(leaveType);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const updateLeaveType = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { name, description, daysAllowed, isPaid, requiresBalance } = req.body;

    const existing = await prisma.leaveType.findUnique({
      where: { id: parseInt(id) },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Leave type not found' });
    }

    if (name && typeof name === 'string' && name.trim() !== existing.name) {
      const duplicate = await prisma.leaveType.findUnique({
        where: { name: name.trim() },
      });
      if (duplicate) {
        return res.status(400).json({ error: 'A leave type with this name already exists' });
      }
    }

    const updated = await prisma.leaveType.update({
      where: { id: parseInt(id) },
      data: {
        name: name && typeof name === 'string' ? name.trim() : existing.name,
        description: description !== undefined ? (description?.trim() || null) : existing.description,
        daysAllowed: typeof daysAllowed === 'number' ? Math.max(0, daysAllowed) : existing.daysAllowed,
        isPaid: isPaid !== undefined ? Boolean(isPaid) : existing.isPaid,
        requiresBalance: requiresBalance !== undefined ? Boolean(requiresBalance) : existing.requiresBalance,
      },
    });

    const userId = (req as any).user?.id;
    if (userId) {
      await logAudit('LEAVE_TYPE_UPDATED', userId, { leaveTypeId: updated.id });
    }

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getLeaveBalances = async (req: Request, res: Response) => {
  try {
    const { employeeId, year } = req.query;
    const targetYear = year ? parseInt(year as string) : new Date().getFullYear();

    if (employeeId) {
      await ensureLeaveBalancesForEmployee(parseInt(employeeId as string), targetYear);
    }

    const where: any = {};
    if (employeeId) where.employeeId = parseInt(employeeId as string);
    if (year) where.year = parseInt(year as string);

    const balances = await prisma.leaveBalance.findMany({
      where,
      include: {
        employee: { include: { department: true, position: true } },
        leaveType: true,
      },
      orderBy: { year: 'desc' },
    });

    res.json(balances);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const cancelLeaveRequest = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user!.id;
    const authUser = (req as any).user;

    const leaveRequest = await prisma.leaveRequest.findUnique({
      where: { id: parseInt(id) },
      include: { employee: true, leaveType: true },
    });

    if (!leaveRequest) {
      return res.status(404).json({ error: 'Leave request not found' });
    }

    const isOwner = leaveRequest.employee?.userId === userId;
    const hasHR = authUser.permissions?.includes('LEAVE_UPDATE');
    if (!isOwner && !hasHR) {
      return res.status(403).json({ error: 'Forbidden: Cannot cancel another employee leave request' });
    }

    if (leaveRequest.status !== 'SUBMITTED' && leaveRequest.status !== 'DRAFT') {
      return res.status(400).json({ error: `Cannot cancel leave request in ${leaveRequest.status} status` });
    }

    const updated = await prisma.leaveRequest.update({
      where: { id: parseInt(id) },
      data: { status: RequestStatus.CANCELLED },
      include: { employee: true, leaveType: true },
    });

    await logAudit('LEAVE_CANCELLED', userId, { leaveRequestId: id });
    res.json({ success: true, data: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};
