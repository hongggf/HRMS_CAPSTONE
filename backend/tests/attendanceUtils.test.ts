import { AttendanceStatus } from '@prisma/client';
import {
  normalizeUtcDate,
  formatUtcDateKey,
  parseWorkingDays,
  getShiftScheduledDailyHours,
  computeCheckInMetrics,
  computeCheckOutMetrics,
  getWorkingDatesInRange,
} from '../src/utils/attendanceUtils';

describe('attendanceUtils business rules', () => {
  const morningShift = {
    startTime: '09:00',
    endTime: '17:00',
    breakDuration: 60,
    workingDays: '1,2,3,4,5',
  };

  it('computes on-time check-in within 15m grace period as PRESENT', () => {
    const date = normalizeUtcDate('2026-10-06T00:00:00Z'); // Tuesday
    const time = new Date('2026-10-06T09:10:00Z');
    expect(computeCheckInMetrics(time, date, morningShift, false)).toEqual({
      lateMinutes: 10,
      status: AttendanceStatus.PRESENT,
    });
  });

  it('flags check-in >15m late as LATE', () => {
    const date = normalizeUtcDate('2026-10-06T00:00:00Z');
    const time = new Date('2026-10-06T09:25:00Z');
    expect(computeCheckInMetrics(time, date, morningShift, false)).toEqual({
      lateMinutes: 25,
      status: AttendanceStatus.LATE,
    });
  });

  it('does not penalize check-in on holiday or weekend', () => {
    const sat = normalizeUtcDate('2026-10-10T00:00:00Z'); // Saturday
    const time = new Date('2026-10-10T10:30:00Z');
    expect(computeCheckInMetrics(time, sat, morningShift, false)).toEqual({
      lateMinutes: 0,
      status: AttendanceStatus.PRESENT,
    });

    const tue = normalizeUtcDate('2026-10-06T00:00:00Z');
    expect(computeCheckInMetrics(new Date('2026-10-06T11:00:00Z'), tue, morningShift, true)).toEqual({
      lateMinutes: 0,
      status: AttendanceStatus.PRESENT,
    });
  });

  it('subtracts shift breakDuration on check-out and detects EARLY_LEAVE', () => {
    const date = normalizeUtcDate('2026-10-06T00:00:00Z');
    const inTime = new Date('2026-10-06T09:00:00Z');
    const fullOut = new Date('2026-10-06T17:00:00Z');
    expect(computeCheckOutMetrics(inTime, fullOut, date, AttendanceStatus.PRESENT, morningShift, false)).toEqual({
      workingMinutes: 420,
      earlyDeparture: 0,
      status: AttendanceStatus.PRESENT,
    });

    const earlyOut = new Date('2026-10-06T16:30:00Z');
    expect(computeCheckOutMetrics(inTime, earlyOut, date, AttendanceStatus.PRESENT, morningShift, false)).toEqual({
      workingMinutes: 390,
      earlyDeparture: 30,
      status: AttendanceStatus.EARLY_LEAVE,
    });
  });

  it('excludes weekends and holidays when counting working days', () => {
    const workingDays = parseWorkingDays('1,2,3,4,5');
    const holidays = new Set(['2026-12-03']); // Thursday holiday
    const dates = getWorkingDatesInRange(
      new Date('2026-12-01T00:00:00Z'), // Tue
      new Date('2026-12-05T00:00:00Z'), // Sat
      workingDays,
      holidays,
    );
    expect(dates.map(formatUtcDateKey)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-04',
    ]);
    expect(getShiftScheduledDailyHours(morningShift)).toBe(7);
  });
});
