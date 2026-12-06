import { Request, Response } from 'express';
import { AttendanceStatus } from '@prisma/client';
import { prisma } from '../config/db';
import {
  checkInSchema,
  checkOutSchema,
  createShiftSchema,
  assignShiftSchema,
  generateTimesheetSchema,
  updateAttendanceSchema,
  createHolidaySchema,
} from '../validators/attendanceValidator';
import { logAudit } from '../services/auditService';
import { notifyUser } from '../services/notificationService';
import {
  normalizeUtcDate,
  formatUtcDateKey,
  parseWorkingDays,
  getShiftScheduledDailyHours,
  computeCheckInMetrics,
  computeCheckOutMetrics,
  getWorkingDatesInRange,
} from '../utils/attendanceUtils';

export const createShift = async (req: Request, res: Response) => {
  try {
    const data = createShiftSchema.parse(req.body);
    const shift = await prisma.shift.create({ data });
    res.status(201).json(shift);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const getShifts = async (_req: Request, res: Response) => {
  try {
    const shifts = await prisma.shift.findMany({
      include: {
        _count: { select: { employeeShifts: true } },
      },
      orderBy: { id: 'asc' },
    });
    res.json(shifts);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const assignShift = async (req: Request, res: Response) => {
  try {
    const data = assignShiftSchema.parse(req.body);
    const userId = (req as any).user!.id;

    // Verify employee exists
    const employee = await prisma.employee.findUnique({ where: { id: data.employeeId } });
    if (!employee) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    // Verify shift exists
    const shift = await prisma.shift.findUnique({ where: { id: data.shiftId } });
    if (!shift) {
      return res.status(404).json({ error: 'Shift not found' });
    }

    const empShift = await prisma.employeeShift.upsert({
      where: { employeeId: data.employeeId },
      update: {
        shiftId: data.shiftId,
        startDate: new Date(data.startDate),
      },
      create: {
        employeeId: data.employeeId,
        shiftId: data.shiftId,
        startDate: new Date(data.startDate),
      },
      include: {
        employee: { include: { department: true, position: true } },
        shift: true,
      },
    });

    await logAudit('SHIFT_ASSIGNED', userId, { employeeId: data.employeeId, shiftId: data.shiftId });
    res.status(201).json(empShift);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const getEmployeeShifts = async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query;
    const where: any = {};
    if (employeeId) where.employeeId = parseInt(employeeId as string);

    const empShifts = await prisma.employeeShift.findMany({
      where,
      include: {
        employee: { include: { department: true, position: true } },
        shift: true,
      },
      orderBy: { id: 'desc' },
    });
    res.json(empShifts);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const checkIn = async (req: Request, res: Response) => {
  try {
    const data = checkInSchema.parse(req.body);
    const userId = (req as any).user?.id || null;

    // Verify employee exists
    const employee = await prisma.employee.findUnique({ where: { id: data.employeeId } });
    if (!employee) {
      return res.status(404).json({ error: 'Employee not found' });
    }

    const now = new Date();
    const checkInTime = data.time ? new Date(data.time) : now;
    const checkInDate = normalizeUtcDate(data.date || checkInTime);

    // Check if already checked in for this date
    const existing = await prisma.attendance.findUnique({
      where: { employeeId_date: { employeeId: data.employeeId, date: checkInDate } },
    });

    if (existing && existing.checkIn) {
      return res.status(400).json({ error: 'Duplicate check-in for the same date is not allowed' });
    }

    const [empShift, holiday] = await Promise.all([
      prisma.employeeShift.findUnique({
        where: { employeeId: data.employeeId },
        include: { shift: true },
      }),
      prisma.holiday.findUnique({ where: { date: checkInDate } }),
    ]);

    const { lateMinutes, status } = computeCheckInMetrics(
      checkInTime,
      checkInDate,
      empShift?.shift,
      Boolean(holiday),
    );

    const attendance = existing
      ? await prisma.attendance.update({
          where: { id: existing.id },
          data: {
            checkIn: checkInTime,
            status,
            lateMinutes,
          },
          include: {
            employee: { include: { department: true, position: true } },
          },
        })
      : await prisma.attendance.create({
          data: {
            employeeId: data.employeeId,
            date: checkInDate,
            checkIn: checkInTime,
            status,
            lateMinutes,
          },
          include: {
            employee: { include: { department: true, position: true } },
          },
        });

    await logAudit('ATTENDANCE_CHECK_IN', userId, { attendanceId: attendance.id });
    if (employee.userId && status === AttendanceStatus.LATE) {
      await notifyUser(
        employee.userId,
        'Attendance Alert: Late Arrival',
        `You checked in ${lateMinutes} minutes late for your scheduled shift on ${formatUtcDateKey(checkInDate)}.`,
        'WARNING',
        'Attendance',
        String(attendance.id),
      );
    }
    res.status(201).json(attendance);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const checkOut = async (req: Request, res: Response) => {
  try {
    let attendanceId = req.params.id ? parseInt(req.params.id) : null;
    const data = checkOutSchema.parse(req.body || {});
    const userId = (req as any).user?.id || null;

    if (!attendanceId && data.employeeId) {
      const active = await prisma.attendance.findFirst({
        where: {
          employeeId: data.employeeId,
          checkIn: { not: null },
          checkOut: null,
        },
        orderBy: { checkIn: 'desc' },
      });
      if (!active) {
        return res.status(404).json({ error: 'No active check-in record found for this employee' });
      }
      attendanceId = active.id;
    }

    if (!attendanceId) {
      return res.status(400).json({ error: 'Attendance ID or employee ID is required for check-out' });
    }

    const attendance = await prisma.attendance.findUnique({
      where: { id: attendanceId },
      include: { employee: true },
    });
    if (!attendance) return res.status(404).json({ error: 'Attendance record not found' });
    if (!attendance.checkIn) return res.status(400).json({ error: 'Cannot check out without a check-in' });
    if (attendance.checkOut) return res.status(400).json({ error: 'Already checked out' });

    const checkInTime = new Date(attendance.checkIn);
    const checkOutTime = data.time ? new Date(data.time) : new Date();

    if (checkOutTime.getTime() < checkInTime.getTime()) {
      return res.status(400).json({ error: 'Check-out time cannot be earlier than check-in time' });
    }

    const attendanceDate = normalizeUtcDate(attendance.date);
    const [empShift, holiday] = await Promise.all([
      prisma.employeeShift.findUnique({
        where: { employeeId: attendance.employeeId },
        include: { shift: true },
      }),
      prisma.holiday.findUnique({ where: { date: attendanceDate } }),
    ]);

    const { workingMinutes, earlyDeparture, status } = computeCheckOutMetrics(
      checkInTime,
      checkOutTime,
      attendanceDate,
      attendance.status,
      empShift?.shift,
      Boolean(holiday),
    );

    const updated = await prisma.attendance.update({
      where: { id: attendanceId },
      data: {
        checkOut: checkOutTime,
        workingMinutes,
        earlyDeparture,
        status,
      },
      include: {
        employee: { include: { department: true, position: true } },
      },
    });

    await logAudit('ATTENDANCE_CHECK_OUT', userId, { attendanceId: updated.id });
    res.json(updated);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const updateAttendance = async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid attendance ID' });

    const data = updateAttendanceSchema.parse(req.body);
    const userId = (req as any).user?.id || null;

    const existing = await prisma.attendance.findUnique({
      where: { id },
      include: { employee: true },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Attendance record not found' });
    }

    const nextCheckIn =
      data.checkIn !== undefined ? (data.checkIn ? new Date(data.checkIn) : null) : existing.checkIn;
    const nextCheckOut =
      data.checkOut !== undefined ? (data.checkOut ? new Date(data.checkOut) : null) : existing.checkOut;

    if (nextCheckIn && nextCheckOut && nextCheckOut.getTime() < nextCheckIn.getTime()) {
      return res.status(400).json({ error: 'Check-out time cannot be earlier than check-in time' });
    }

    const attendanceDate = normalizeUtcDate(existing.date);
    const [empShift, holiday] = await Promise.all([
      prisma.employeeShift.findUnique({
        where: { employeeId: existing.employeeId },
        include: { shift: true },
      }),
      prisma.holiday.findUnique({ where: { date: attendanceDate } }),
    ]);

    let lateMinutes = 0;
    let earlyDeparture = 0;
    let workingMinutes = 0;
    let computedStatus: AttendanceStatus = data.status
      ? (data.status as AttendanceStatus)
      : existing.status;

    if (nextCheckIn) {
      const inMetrics = computeCheckInMetrics(
        nextCheckIn,
        attendanceDate,
        empShift?.shift,
        Boolean(holiday),
      );
      lateMinutes = inMetrics.lateMinutes;
      if (!data.status) {
        computedStatus = inMetrics.status;
      }

      if (nextCheckOut) {
        const outMetrics = computeCheckOutMetrics(
          nextCheckIn,
          nextCheckOut,
          attendanceDate,
          computedStatus,
          empShift?.shift,
          Boolean(holiday),
        );
        workingMinutes = outMetrics.workingMinutes;
        earlyDeparture = outMetrics.earlyDeparture;
        if (!data.status) {
          computedStatus = outMetrics.status;
        }
      }
    }

    const updated = await prisma.attendance.update({
      where: { id },
      data: {
        checkIn: nextCheckIn,
        checkOut: nextCheckOut,
        status: computedStatus,
        lateMinutes,
        earlyDeparture,
        workingMinutes,
      },
      include: {
        employee: { include: { department: true, position: true } },
      },
    });

    await logAudit('ATTENDANCE_CORRECTED', userId, {
      attendanceId: id,
      employeeId: existing.employeeId,
      reason: data.reason,
      before: {
        checkIn: existing.checkIn,
        checkOut: existing.checkOut,
        status: existing.status,
        workingMinutes: existing.workingMinutes,
      },
      after: {
        checkIn: updated.checkIn,
        checkOut: updated.checkOut,
        status: updated.status,
        workingMinutes: updated.workingMinutes,
      },
    });

    res.json(updated);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const getAttendances = async (req: Request, res: Response) => {
  try {
    const { employeeId, status, date, startDate, endDate } = req.query;
    const where: any = {};

    if (employeeId) where.employeeId = parseInt(employeeId as string);
    if (status) where.status = status as AttendanceStatus;
    if (date) {
      where.date = new Date(date as string);
    } else if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate as string);
      if (endDate) where.date.lte = new Date(endDate as string);
    }

    const records = await prisma.attendance.findMany({
      where,
      include: {
        employee: {
          include: { department: true, position: true },
        },
      },
      orderBy: { date: 'desc' },
    });

    res.json(records);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getTodayAttendance = async (req: Request, res: Response) => {
  try {
    const rawId = req.params.employeeId || (req.query.employeeId as string);
    const employeeId = parseInt(rawId);
    if (!employeeId) return res.status(400).json({ error: 'Employee ID is required' });

    const todayUtc = normalizeUtcDate();

    // Look for today's UTC record first, or any active unclosed punch
    const record =
      (await prisma.attendance.findUnique({
        where: { employeeId_date: { employeeId, date: todayUtc } },
        include: {
          employee: { include: { department: true, position: true } },
        },
      })) ||
      (await prisma.attendance.findFirst({
        where: {
          employeeId,
          checkIn: { not: null },
          checkOut: null,
        },
        orderBy: { checkIn: 'desc' },
        include: {
          employee: { include: { department: true, position: true } },
        },
      }));

    res.json(record || null);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getHolidays = async (_req: Request, res: Response) => {
  try {
    const holidays = await prisma.holiday.findMany({
      orderBy: { date: 'asc' },
    });
    res.json(holidays);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const createHoliday = async (req: Request, res: Response) => {
  try {
    const data = createHolidaySchema.parse(req.body);
    const userId = (req as any).user?.id || null;
    const holidayDate = normalizeUtcDate(data.date);

    const existing = await prisma.holiday.findUnique({ where: { date: holidayDate } });
    if (existing) {
      return res.status(400).json({ error: 'A holiday already exists on this date' });
    }

    const holiday = await prisma.holiday.create({
      data: {
        name: data.name.trim(),
        date: holidayDate,
      },
    });

    await logAudit('ATTENDANCE_HOLIDAY_CREATED', userId, { holidayId: holiday.id, name: holiday.name });
    res.status(201).json(holiday);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const deleteHoliday = async (req: Request, res: Response) => {
  try {
    const id = parseInt(req.params.id);
    if (isNaN(id)) return res.status(400).json({ error: 'Invalid holiday ID' });

    const userId = (req as any).user?.id || null;
    const existing = await prisma.holiday.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Holiday not found' });

    await prisma.holiday.delete({ where: { id } });
    await logAudit('ATTENDANCE_HOLIDAY_DELETED', userId, { holidayId: id, name: existing.name });
    res.json({ success: true });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

const computeAndUpsertTimesheet = async (
  employeeId: number,
  startDate: Date,
  endDate: Date,
  holidayKeys: Set<string>,
) => {
  const [attendances, overtimes, approvedLeaves, empShift] = await Promise.all([
    prisma.attendance.findMany({
      where: {
        employeeId,
        date: { gte: startDate, lte: endDate },
        checkOut: { not: null },
      },
    }),
    prisma.overtimeRequest.findMany({
      where: {
        employeeId,
        status: 'APPROVED',
        date: { gte: startDate, lte: endDate },
      },
    }),
    prisma.leaveRequest.findMany({
      where: {
        employeeId,
        status: 'APPROVED',
        startDate: { lte: endDate },
        endDate: { gte: startDate },
        leaveType: { isPaid: true },
      },
      include: { leaveType: true },
    }),
    prisma.employeeShift.findUnique({
      where: { employeeId },
      include: { shift: true },
    }),
  ]);

  const totalWorkingMinutes = attendances.reduce((acc, a) => acc + a.workingMinutes, 0);
  const regularHours = Math.round((totalWorkingMinutes / 60) * 100) / 100;
  const overtimeHours = Math.round(overtimes.reduce((acc, o) => acc + o.hours, 0) * 100) / 100;

  const workingDaysSet = parseWorkingDays(empShift?.shift?.workingDays);
  const dailyHours = getShiftScheduledDailyHours(empShift?.shift);
  const paidLeaveDateKeys = new Set<string>();

  for (const lr of approvedLeaves) {
    const clippedStart = lr.startDate.getTime() > startDate.getTime() ? lr.startDate : startDate;
    const clippedEnd = lr.endDate.getTime() < endDate.getTime() ? lr.endDate : endDate;
    const dates = getWorkingDatesInRange(clippedStart, clippedEnd, workingDaysSet, holidayKeys);
    for (const d of dates) {
      paidLeaveDateKeys.add(formatUtcDateKey(d));
    }
  }

  const leaveHours = Math.round(paidLeaveDateKeys.size * dailyHours * 100) / 100;
  const totalHours = Math.round((regularHours + overtimeHours + leaveHours) * 100) / 100;

  return prisma.timesheet.upsert({
    where: {
      employeeId_startDate_endDate: {
        employeeId,
        startDate,
        endDate,
      },
    },
    update: {
      regularHours,
      overtimeHours,
      leaveHours,
      totalHours,
    },
    create: {
      employeeId,
      startDate,
      endDate,
      regularHours,
      overtimeHours,
      leaveHours,
      totalHours,
    },
    include: {
      employee: { include: { department: true, position: true } },
    },
  });
};

export const generateTimesheet = async (req: Request, res: Response) => {
  try {
    const data = generateTimesheetSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const startDate = normalizeUtcDate(data.startDate);
    const endDate = normalizeUtcDate(data.endDate);

    if (endDate.getTime() < startDate.getTime()) {
      return res.status(400).json({ error: 'End date cannot be earlier than start date' });
    }

    const holidays = await prisma.holiday.findMany({
      where: { date: { gte: startDate, lte: endDate } },
    });
    const holidayKeys = new Set(holidays.map((h) => formatUtcDateKey(h.date)));

    // Single-employee mode (preserves direct Timesheet response shape)
    if (data.employeeId) {
      const timesheet = await computeAndUpsertTimesheet(
        data.employeeId,
        startDate,
        endDate,
        holidayKeys,
      );
      await logAudit('TIMESHEET_GENERATED', userId, { timesheetId: timesheet.id });
      return res.json(timesheet);
    }

    // Bulk mode: specified employeeIds or all ACTIVE employees
    const targetEmployees = data.employeeIds?.length
      ? await prisma.employee.findMany({
          where: { id: { in: data.employeeIds } },
          select: { id: true },
        })
      : await prisma.employee.findMany({
          where: { status: 'ACTIVE' },
          select: { id: true },
        });

    const timesheets = [];
    for (const emp of targetEmployees) {
      const ts = await computeAndUpsertTimesheet(emp.id, startDate, endDate, holidayKeys);
      timesheets.push(ts);
    }

    await logAudit('TIMESHEET_BULK_GENERATED', userId, {
      count: timesheets.length,
      startDate: formatUtcDateKey(startDate),
      endDate: formatUtcDateKey(endDate),
    });

    res.json({ count: timesheets.length, timesheets });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const getTimesheets = async (req: Request, res: Response) => {
  try {
    const { employeeId, startDate, endDate } = req.query;
    const where: any = {};

    if (employeeId) where.employeeId = parseInt(employeeId as string);
    if (startDate) where.startDate = { gte: new Date(startDate as string) };
    if (endDate) where.endDate = { lte: new Date(endDate as string) };

    const timesheets = await prisma.timesheet.findMany({
      where,
      include: {
        employee: { include: { department: true, position: true } },
      },
      orderBy: { startDate: 'desc' },
    });

    res.json(timesheets);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};
