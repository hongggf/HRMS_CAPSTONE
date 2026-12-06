import { AttendanceStatus } from '@prisma/client';

export interface ShiftScheduleLike {
  startTime: string;
  endTime: string;
  breakDuration: number;
  workingDays: string;
}

/**
 * Normalizes a date or ISO string to UTC midnight (00:00:00.000Z).
 */
export const normalizeUtcDate = (input?: string | Date): Date => {
  const d = input ? new Date(input) : new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

/**
 * Formats a Date to YYYY-MM-DD in UTC.
 */
export const formatUtcDateKey = (d: Date): string => {
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Parses comma-separated working days (0=Sun..6=Sat, treating 7 as 0).
 * Defaults to Mon-Fri (1..5) if blank.
 */
export const parseWorkingDays = (workingDays?: string | null): Set<number> => {
  if (!workingDays || !workingDays.trim()) {
    return new Set([1, 2, 3, 4, 5]);
  }
  const parsed = workingDays
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n) && n >= 0 && n <= 7)
    .map((n) => (n === 7 ? 0 : n));
  return parsed.length > 0 ? new Set(parsed) : new Set([1, 2, 3, 4, 5]);
};

const parseTimeHHMM = (hhmm: string): [number, number] => {
  const clean = hhmm.includes(':') ? hhmm : `${hhmm.slice(0, 2)}:${hhmm.slice(2, 4)}`;
  const [h, m] = clean.split(':').map((v) => parseInt(v, 10) || 0);
  return [h, m];
};

/**
 * Computes net scheduled daily working hours for a shift (defaults to 8h).
 */
export const getShiftScheduledDailyHours = (shift?: ShiftScheduleLike | null): number => {
  if (!shift) return 8;
  const [sh, sm] = parseTimeHHMM(shift.startTime);
  const [eh, em] = parseTimeHHMM(shift.endTime);
  let totalMins = eh * 60 + em - (sh * 60 + sm);
  if (totalMins <= 0) totalMins += 24 * 60;
  const netMins = Math.max(0, totalMins - (shift.breakDuration || 0));
  return Math.round((netMins / 60) * 100) / 100;
};

/**
 * Computes late minutes and initial attendance status at check-in.
 * Non-working days and holidays do not penalize the employee as LATE.
 */
export const computeCheckInMetrics = (
  checkInTime: Date,
  attendanceDate: Date,
  shift?: ShiftScheduleLike | null,
  isHoliday = false,
): { lateMinutes: number; status: AttendanceStatus } => {
  if (!shift || isHoliday) {
    return { lateMinutes: 0, status: AttendanceStatus.PRESENT };
  }

  const workingDays = parseWorkingDays(shift.workingDays);
  if (!workingDays.has(attendanceDate.getUTCDay())) {
    return { lateMinutes: 0, status: AttendanceStatus.PRESENT };
  }

  const [shiftHour, shiftMinute] = parseTimeHHMM(shift.startTime);
  const expectedStart = new Date(attendanceDate);
  expectedStart.setUTCHours(shiftHour, shiftMinute, 0, 0);

  const diffMs = checkInTime.getTime() - expectedStart.getTime();
  if (diffMs > 0) {
    const lateMinutes = Math.floor(diffMs / 60000);
    return {
      lateMinutes,
      status: lateMinutes > 15 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT,
    };
  }

  return { lateMinutes: 0, status: AttendanceStatus.PRESENT };
};

/**
 * Computes net working minutes (subtracting shift breakDuration when elapsed > breakDuration)
 * and early departure minutes at check-out.
 */
export const computeCheckOutMetrics = (
  checkInTime: Date,
  checkOutTime: Date,
  attendanceDate: Date,
  currentStatus: AttendanceStatus,
  shift?: ShiftScheduleLike | null,
  isHoliday = false,
): { workingMinutes: number; earlyDeparture: number; status: AttendanceStatus } => {
  const rawMinutes = Math.max(
    0,
    Math.floor((checkOutTime.getTime() - checkInTime.getTime()) / 60000),
  );
  const breakMins = shift?.breakDuration ?? 0;
  const workingMinutes =
    breakMins > 0 && rawMinutes > breakMins ? rawMinutes - breakMins : rawMinutes;

  let earlyDeparture = 0;
  let status = currentStatus;

  if (shift && !isHoliday) {
    const workingDays = parseWorkingDays(shift.workingDays);
    if (workingDays.has(attendanceDate.getUTCDay())) {
      const [sh, sm] = parseTimeHHMM(shift.startTime);
      const [eh, em] = parseTimeHHMM(shift.endTime);
      const expectedEnd = new Date(attendanceDate);
      expectedEnd.setUTCHours(eh, em, 0, 0);
      // Support overnight shifts where endTime <= startTime
      if (eh * 60 + em <= sh * 60 + sm) {
        expectedEnd.setUTCDate(expectedEnd.getUTCDate() + 1);
      }

      if (checkOutTime.getTime() < expectedEnd.getTime()) {
        earlyDeparture = Math.floor((expectedEnd.getTime() - checkOutTime.getTime()) / 60000);
        if (earlyDeparture > 0 && status === AttendanceStatus.PRESENT) {
          status = AttendanceStatus.EARLY_LEAVE;
        }
      }
    }
  }

  return { workingMinutes, earlyDeparture, status };
};

/**
 * Returns all UTC working dates within [startDate, endDate] inclusive,
 * excluding non-working weekdays and configured company holidays.
 */
export const getWorkingDatesInRange = (
  startDate: Date,
  endDate: Date,
  workingDays: Set<number>,
  holidayKeys: Set<string>,
): Date[] => {
  const start = normalizeUtcDate(startDate);
  const end = normalizeUtcDate(endDate);
  const dates: Date[] = [];

  const cursor = new Date(start);
  while (cursor.getTime() <= end.getTime()) {
    const key = formatUtcDateKey(cursor);
    if (workingDays.has(cursor.getUTCDay()) && !holidayKeys.has(key)) {
      dates.push(new Date(cursor));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
};
