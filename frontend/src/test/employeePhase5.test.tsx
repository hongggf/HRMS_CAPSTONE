import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EmployeeAttendancePage } from '../pages/employee/EmployeeAttendancePage';
import { EmployeeLeavePage } from '../pages/employee/EmployeeLeavePage';
import { EmployeeProfilePage } from '../pages/employee/EmployeeProfilePage';
import { EmployeeNotificationsPage } from '../pages/employee/EmployeeNotificationsPage';
import { attendanceApi } from '../api/attendance';
import { employeeApi } from '../api/employee';
import { notificationApi } from '../api/notification';

// Mock APIs
vi.mock('../api/attendance', () => ({
  attendanceApi: {
    checkIn: vi.fn(),
    checkOut: vi.fn(),
    getMyAttendance: vi.fn(),
    getMyShifts: vi.fn(),
    getMyLeaveBalances: vi.fn(),
    getMyLeaveRequests: vi.fn(),
    getLeaveTypes: vi.fn(),
    createLeaveRequest: vi.fn(),
    cancelLeaveRequest: vi.fn(),
  },
}));

vi.mock('../api/employee', () => ({
  employeeApi: {
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
    uploadDocument: vi.fn(),
    fetchDocumentBlob: vi.fn(),
  },
}));

vi.mock('../api/notification', () => ({
  notificationApi: {
    getNotifications: vi.fn(),
    getUnreadCount: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  },
}));

const mockProfile = {
  id: 101,
  employeeId: 'EMP-0101',
  firstName: 'Alice',
  lastName: 'Engineer',
  email: 'alice@company.local',
  phone: '123-456-7890',
  gender: 'FEMALE',
  status: 'ACTIVE',
  department: { id: 1, name: 'Engineering' },
  position: { id: 2, title: 'Senior Software Engineer' },
  hireDate: '2025-01-15',
  employmentType: 'FULL_TIME',
  documents: [
    {
      id: 1,
      employeeId: 101,
      documentType: 'CERTIFICATE',
      fileName: 'aws_cert.pdf',
      fileUrl: '/uploads/aws_cert.pdf',
      fileSize: 1024,
      verified: true,
      createdAt: '2026-02-01T00:00:00.000Z',
    },
  ],
};

const createTestQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

describe('Phase 5: Employee Self-Service Attendance, Leave, Profile & Notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('EmployeeAttendancePage', () => {
    it('renders punch widget and allows employee to check in', async () => {
      vi.mocked(employeeApi.getMyProfile).mockResolvedValue(mockProfile as any);
      vi.mocked(attendanceApi.getMyAttendance).mockResolvedValue([]);
      vi.mocked(attendanceApi.getMyShifts).mockResolvedValue([
        {
          id: 1,
          employeeId: 101,
          shiftId: 10,
          startDate: '2026-01-01',
          shift: {
            id: 10,
            name: 'Standard Morning Shift',
            startTime: '09:00',
            endTime: '17:00',
            breakDuration: 60,
            workingDays: '1,2,3,4,5',
          },
        },
      ]);
      vi.mocked(attendanceApi.checkIn).mockResolvedValue({
        id: 99,
        employeeId: 101,
        date: '2026-11-23',
        checkIn: new Date().toISOString(),
        checkOut: null,
        status: 'PRESENT',
        lateMinutes: 0,
        earlyDeparture: 0,
        workingMinutes: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      render(
        <QueryClientProvider client={createTestQueryClient()}>
          <EmployeeAttendancePage />
        </QueryClientProvider>,
      );

      expect(await screen.findByText('My Attendance')).toBeInTheDocument();
      expect(screen.getByText('Standard Morning Shift')).toBeInTheDocument();

      const checkInBtn = screen.getByRole('button', { name: /check in now/i });
      expect(checkInBtn).toBeInTheDocument();
      fireEvent.click(checkInBtn);

      await waitFor(() => {
        expect(attendanceApi.checkIn).toHaveBeenCalledWith(
          expect.objectContaining({
            employeeId: 101,
          }),
        );
      });
    });

    it('renders check out button when employee is checked in', async () => {
      const today = new Date().toISOString().split('T')[0];
      vi.mocked(employeeApi.getMyProfile).mockResolvedValue(mockProfile as any);
      vi.mocked(attendanceApi.getMyAttendance).mockResolvedValue([
        {
          id: 55,
          employeeId: 101,
          date: today,
          checkIn: `${today}T08:55:00.000Z`,
          checkOut: null,
          status: 'PRESENT',
          lateMinutes: 0,
          earlyDeparture: 0,
          workingMinutes: 0,
          createdAt: `${today}T08:55:00.000Z`,
          updatedAt: `${today}T08:55:00.000Z`,
        },
      ]);
      vi.mocked(attendanceApi.getMyShifts).mockResolvedValue([]);
      vi.mocked(attendanceApi.checkOut).mockResolvedValue({
        id: 55,
        employeeId: 101,
        date: today,
        checkIn: `${today}T08:55:00.000Z`,
        checkOut: `${today}T17:05:00.000Z`,
        status: 'PRESENT',
        lateMinutes: 0,
        earlyDeparture: 0,
        workingMinutes: 490,
        createdAt: `${today}T08:55:00.000Z`,
        updatedAt: `${today}T17:05:00.000Z`,
      });

      render(
        <QueryClientProvider client={createTestQueryClient()}>
          <EmployeeAttendancePage />
        </QueryClientProvider>,
      );

      const checkOutBtn = await screen.findByRole('button', { name: /check out now/i });
      expect(checkOutBtn).toBeInTheDocument();
      fireEvent.click(checkOutBtn);

      await waitFor(() => {
        expect(attendanceApi.checkOut).toHaveBeenCalledWith(
          55,
          expect.objectContaining({
            employeeId: 101,
          }),
        );
      });
    });
  });

  describe('EmployeeLeavePage', () => {
    it('renders leave balances and permits cancellation of pending requests', async () => {
      vi.mocked(employeeApi.getMyProfile).mockResolvedValue(mockProfile as any);
      vi.mocked(attendanceApi.getMyLeaveBalances).mockResolvedValue([
        {
          id: 1,
          employeeId: 101,
          leaveTypeId: 1,
          year: 2026,
          balance: 15,
          used: 3,
          leaveType: {
            id: 1,
            name: 'Annual Vacation',
            daysAllowed: 15,
            isPaid: true,
            requiresBalance: true,
          },
        },
      ]);
      vi.mocked(attendanceApi.getLeaveTypes).mockResolvedValue([
        { id: 1, name: 'Annual Vacation', daysAllowed: 15, isPaid: true, requiresBalance: true },
      ]);
      vi.mocked(attendanceApi.getMyLeaveRequests).mockResolvedValue([
        {
          id: 77,
          employeeId: 101,
          leaveTypeId: 1,
          startDate: '2026-12-10',
          endDate: '2026-12-12',
          reason: 'Winter family vacation',
          status: 'SUBMITTED',
          createdAt: '2026-11-20',
          updatedAt: '2026-11-20',
          leaveType: { id: 1, name: 'Annual Vacation', daysAllowed: 15, isPaid: true, requiresBalance: true },
        },
      ]);
      vi.mocked(attendanceApi.cancelLeaveRequest).mockResolvedValue({
        success: true,
        data: {} as any,
      });

      render(
        <QueryClientProvider client={createTestQueryClient()}>
          <EmployeeLeavePage />
        </QueryClientProvider>,
      );

      expect((await screen.findAllByText('Annual Vacation')).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('12d')).toBeInTheDocument(); // 15 - 3 = 12 remaining
      expect(screen.getByText('Winter family vacation')).toBeInTheDocument();

      const cancelBtn = screen.getByRole('button', { name: /cancel/i });
      expect(cancelBtn).toBeInTheDocument();
      fireEvent.click(cancelBtn);

      // Ant Design Popconfirm button
      const confirmBtn = await screen.findByText(/yes, cancel/i);
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(attendanceApi.cancelLeaveRequest).toHaveBeenCalledWith(77);
      });
    });
  });

  describe('EmployeeProfilePage', () => {
    it('renders profile details and allows contact phone update', async () => {
      vi.mocked(employeeApi.getMyProfile).mockResolvedValue(mockProfile as any);
      vi.mocked(employeeApi.updateMyProfile).mockResolvedValue({
        ...mockProfile,
        phone: '555-0199',
      } as any);

      render(
        <QueryClientProvider client={createTestQueryClient()}>
          <EmployeeProfilePage />
        </QueryClientProvider>,
      );

      expect((await screen.findAllByText('Alice Engineer')).length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText('EMP-0101').length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText(/Senior Software Engineer/i).length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('aws_cert.pdf')).toBeInTheDocument();

      // View document triggers authenticated blob fetch & preview modal
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-doc-url');
      globalThis.URL.revokeObjectURL = vi.fn();
      vi.mocked(employeeApi.fetchDocumentBlob).mockResolvedValue(
        new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
      );
      fireEvent.click(screen.getByRole('button', { name: /view/i }));
      await waitFor(() => {
        expect(employeeApi.fetchDocumentBlob).toHaveBeenCalledWith(101, 1, false);
      });

      // Open Edit Contact Modal
      const editBtn = screen.getByRole('button', { name: /edit contact/i });
      fireEvent.click(editBtn);

      const saveBtn = await screen.findByRole('button', { name: /save changes/i });
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(employeeApi.updateMyProfile).toHaveBeenCalled();
      });
    });
  });

  describe('EmployeeNotificationsPage', () => {
    it('renders notifications and allows marking as read', async () => {
      vi.mocked(notificationApi.getNotifications).mockResolvedValue([
        {
          id: 12,
          recipientId: 1,
          title: 'Leave Approved',
          message: 'Your leave for Dec 10 - Dec 12 has been approved.',
          type: 'SUCCESS',
          entityType: 'LeaveRequest',
          entityId: '77',
          isRead: false,
          createdAt: new Date().toISOString(),
        },
      ]);
      vi.mocked(notificationApi.getUnreadCount).mockResolvedValue(1);
      vi.mocked(notificationApi.markAsRead).mockResolvedValue({ success: true, count: 0 });

      render(
        <QueryClientProvider client={createTestQueryClient()}>
          <EmployeeNotificationsPage />
        </QueryClientProvider>,
      );

      expect(await screen.findByText('Leave Approved')).toBeInTheDocument();
      expect(screen.getByText(/Your leave for Dec 10 - Dec 12 has been approved/i)).toBeInTheDocument();

      const markReadBtn = screen.getByRole('button', { name: /mark as read/i });
      fireEvent.click(markReadBtn);

      await waitFor(() => {
        expect(notificationApi.markAsRead).toHaveBeenCalledWith(12);
      });
    });
  });
});
