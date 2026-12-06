import React, { useState, useMemo } from 'react';
import {
  Card,
  Tabs,
  Table,
  Button,
  Select,
  Space,
  Tag,
  Row,
  Col,
  Statistic,
  Typography,
  Tooltip,
  Popconfirm,
  Badge,
  message,
  Empty,
  Segmented,
  Modal,
  Form,
  Input,
  DatePicker,
} from 'antd';
import {
  ClockCircleOutlined,
  CalendarOutlined,
  FieldTimeOutlined,
  ScheduleOutlined,
  FileTextOutlined,
  PlusOutlined,
  ReloadOutlined,
  CheckOutlined,
  CloseOutlined,
  EyeOutlined,
  UserSwitchOutlined,
  ExclamationCircleOutlined,
  AuditOutlined,
  BarChartOutlined,
  HistoryOutlined,
  WarningOutlined,
  SettingOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { attendanceApi } from '../../api/attendance';
import { employeeApi } from '../../api/employee';
import { useAuthStore } from '../../store/useAuthStore';
import {
  AttendanceRecord,
  Shift,
  EmployeeShift,
  LeaveRequest,
  OvertimeRequest,
  Timesheet,
  LeaveType,
  Holiday,
} from '../../types/attendance';
import { Employee } from '../../types/employee';
import {
  formatDateOnly,
  formatTimestamp,
  formatWorkingDuration,
  DOCUMENTED_TIMEZONE,
} from '../../utils/dateUtils';
import { AttendanceCorrectionModal } from './AttendanceCorrectionModal';
import { CreateShiftModal } from './CreateShiftModal';
import { AssignShiftModal } from './AssignShiftModal';
import { CreateLeaveModal } from './CreateLeaveModal';
import { ManageLeaveTypesModal } from './ManageLeaveTypesModal';
import { CreateOvertimeModal } from './CreateOvertimeModal';
import { GenerateTimesheetModal } from './GenerateTimesheetModal';
import { AttendanceDetailDrawer, DetailItem } from './AttendanceDetailDrawer';

const { Title, Text } = Typography;

export const AttendancePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const currentUserId = user?.id;

  // 4 streamlined tabs
  const [activeTab, setActiveTab] = useState<string>('records');

  // Filters
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<
    number | undefined
  >(undefined);
  const [selectedStatus, setSelectedStatus] = useState<string | undefined>(
    undefined,
  );
  const [recordScope, setRecordScope] = useState<'ALL' | 'EXCEPTIONS'>('ALL');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<
    number | undefined
  >(undefined);

  // Modals & Drawers
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [selectedRecordForCorrection, setSelectedRecordForCorrection] =
    useState<AttendanceRecord | null>(null);
  const [createShiftOpen, setCreateShiftOpen] = useState(false);
  const [assignShiftOpen, setAssignShiftOpen] = useState(false);
  const [createLeaveOpen, setCreateLeaveOpen] = useState(false);
  const [manageLeaveTypesOpen, setManageLeaveTypesOpen] = useState(false);
  const [createOvertimeOpen, setCreateOvertimeOpen] = useState(false);
  const [generateTimesheetOpen, setGenerateTimesheetOpen] = useState(false);
  const [createHolidayOpen, setCreateHolidayOpen] = useState(false);
  const [holidayForm] = Form.useForm();
  const [detailItem, setDetailItem] = useState<DetailItem | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  // ================= Queries =================
  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: ['employees-for-attendance'],
    queryFn: () => employeeApi.list(),
  });

  const {
    data: attendances = [],
    isLoading: loadingAttendances,
    refetch: refetchAttendances,
  } = useQuery<AttendanceRecord[]>({
    queryKey: ['attendance-records', selectedEmployeeId, selectedStatus],
    queryFn: () =>
      attendanceApi.getAttendances({
        employeeId: selectedEmployeeId,
        status: selectedStatus,
      }),
  });

  const {
    data: shifts = [],
    isLoading: loadingShifts,
    refetch: refetchShifts,
  } = useQuery<Shift[]>({
    queryKey: ['shifts-list'],
    queryFn: () => attendanceApi.getShifts(),
  });

  const {
    data: employeeShifts = [],
    isLoading: loadingEmpShifts,
    refetch: refetchEmpShifts,
  } = useQuery<EmployeeShift[]>({
    queryKey: ['employee-shifts-list', selectedEmployeeId],
    queryFn: () => attendanceApi.getEmployeeShifts(selectedEmployeeId),
  });

  const {
    data: holidays = [],
    isLoading: loadingHolidays,
    refetch: refetchHolidays,
  } = useQuery<Holiday[]>({
    queryKey: ['holidays-list'],
    queryFn: () =>
      attendanceApi.getHolidays ? attendanceApi.getHolidays() : Promise.resolve([]),
  });

  const { data: leaveTypes = [] } = useQuery<LeaveType[]>({
    queryKey: ['leave-types-list'],
    queryFn: () => attendanceApi.getLeaveTypes(),
  });

  const {
    data: leaveRequests = [],
    isLoading: loadingLeaves,
    refetch: refetchLeaves,
  } = useQuery<LeaveRequest[]>({
    queryKey: ['leave-requests-list', selectedEmployeeId, selectedStatus],
    queryFn: () =>
      attendanceApi.getLeaveRequests({
        employeeId: selectedEmployeeId,
        status: selectedStatus,
      }),
  });

  const {
    data: overtimeRequests = [],
    isLoading: loadingOvertime,
    refetch: refetchOvertime,
  } = useQuery<OvertimeRequest[]>({
    queryKey: ['overtime-requests-list', selectedEmployeeId, selectedStatus],
    queryFn: () =>
      attendanceApi.getOvertimeRequests({
        employeeId: selectedEmployeeId,
        status: selectedStatus,
      }),
  });

  const {
    data: timesheets = [],
    isLoading: loadingTimesheets,
    refetch: refetchTimesheets,
  } = useQuery<Timesheet[]>({
    queryKey: ['timesheets-list', selectedEmployeeId],
    queryFn: () =>
      attendanceApi.getTimesheets({
        employeeId: selectedEmployeeId,
      }),
  });

  const {
    data: reportData,
    isLoading: loadingReport,
    refetch: refetchReport,
  } = useQuery({
    queryKey: ['attendance-report', selectedDepartmentId],
    queryFn: () =>
      attendanceApi.getAttendanceReport({
        departmentId: selectedDepartmentId,
      }),
  });

  const {
    data: auditLogData,
    isLoading: loadingAudit,
    refetch: refetchAudit,
  } = useQuery({
    queryKey: ['attendance-audit-logs'],
    queryFn: () => attendanceApi.getAttendanceAuditLogs({ limit: 30 }),
  });

  const handleRefetchAll = () => {
    refetchAttendances();
    refetchShifts();
    refetchEmpShifts();
    refetchHolidays();
    refetchLeaves();
    refetchOvertime();
    refetchTimesheets();
    refetchReport();
    refetchAudit();
  };

  // ================= Mutations =================
  const leaveStatusMutation = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: number;
      status: 'APPROVED' | 'REJECTED';
    }) => {
      setProcessingId(`leave-${id}`);
      return attendanceApi.updateLeaveStatus(id, status);
    },
    onSuccess: (_, variables) => {
      message.success(
        `Leave request ${variables.status.toLowerCase()} successfully`,
      );
      queryClient.invalidateQueries({ queryKey: ['leave-requests-list'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-records'] });
      setProcessingId(null);
    },
    onError: (err: any) => {
      message.error(err.response?.data?.error || err.message || 'Action failed');
      setProcessingId(null);
    },
  });

  const overtimeStatusMutation = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: number;
      status: 'APPROVED' | 'REJECTED';
    }) => {
      setProcessingId(`overtime-${id}`);
      return attendanceApi.updateOvertimeStatus(id, status);
    },
    onSuccess: (_, variables) => {
      message.success(
        `Overtime request ${variables.status.toLowerCase()} successfully`,
      );
      queryClient.invalidateQueries({ queryKey: ['overtime-requests-list'] });
      setProcessingId(null);
    },
    onError: (err: any) => {
      message.error(err.response?.data?.error || err.message || 'Action failed');
      setProcessingId(null);
    },
  });

  const createHolidayMutation = useMutation({
    mutationFn: (values: { name: string; date: dayjs.Dayjs }) =>
      attendanceApi.createHoliday({
        name: values.name.trim(),
        date: values.date.format('YYYY-MM-DD') + 'T00:00:00.000Z',
      }),
    onSuccess: () => {
      message.success('Holiday added');
      setCreateHolidayOpen(false);
      holidayForm.resetFields();
      queryClient.invalidateQueries({ queryKey: ['holidays-list'] });
    },
    onError: (err: any) => {
      message.error(err.response?.data?.error || err.message || 'Failed to add holiday');
    },
  });

  const deleteHolidayMutation = useMutation({
    mutationFn: (id: number) => attendanceApi.deleteHoliday(id),
    onSuccess: () => {
      message.success('Holiday removed');
      queryClient.invalidateQueries({ queryKey: ['holidays-list'] });
    },
    onError: (err: any) => {
      message.error(err.response?.data?.error || err.message || 'Failed to delete holiday');
    },
  });

  // ================= Aggregations =================
  const departments = useMemo(() => {
    const map = new Map<number, string>();
    employees.forEach((e) => {
      if (e.department) map.set(e.department.id, e.department.name);
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [employees]);

  const todayPresentCount = useMemo(
    () =>
      attendances.filter(
        (a) =>
          a.status === 'PRESENT' ||
          a.status === 'LATE' ||
          a.status === 'EARLY_LEAVE',
      ).length,
    [attendances],
  );

  const lateArrivalsCount = useMemo(
    () =>
      attendances.filter((a) => a.lateMinutes > 0 || a.status === 'LATE')
        .length,
    [attendances],
  );

  const missingCheckOutCount = useMemo(
    () =>
      attendances.filter((a) => a.checkIn !== null && a.checkOut === null)
        .length,
    [attendances],
  );

  const pendingLeavesCount = useMemo(
    () => leaveRequests.filter((l) => l.status === 'SUBMITTED').length,
    [leaveRequests],
  );

  const pendingOvertimeCount = useMemo(
    () => overtimeRequests.filter((o) => o.status === 'SUBMITTED').length,
    [overtimeRequests],
  );

  const exceptionRecords = useMemo(
    () =>
      attendances.filter(
        (a) =>
          (a.checkIn !== null && a.checkOut === null) ||
          a.lateMinutes > 0 ||
          a.earlyDeparture > 0 ||
          a.status === 'LATE' ||
          a.status === 'EARLY_LEAVE' ||
          a.status === 'ABSENT',
      ),
    [attendances],
  );

  const visibleAttendances =
    recordScope === 'EXCEPTIONS' ? exceptionRecords : attendances;

  // ================= Columns =================
  const renderEmployeeCell = (emp?: Employee, fallbackId?: number) => (
    <div>
      <Text strong>
        {emp ? `${emp.firstName} ${emp.lastName}` : `ID: ${fallbackId}`}
      </Text>
      <div style={{ fontSize: 12, color: '#888' }}>
        {emp?.employeeId} | {emp?.department?.name || 'No Dept'}
      </div>
    </div>
  );

  const attendanceColumns: ColumnsType<AttendanceRecord> = [
    {
      title: 'Employee',
      key: 'employee',
      render: (_, r) => renderEmployeeCell(r.employee, r.employeeId),
    },
    {
      title: `Date (${DOCUMENTED_TIMEZONE})`,
      dataIndex: 'date',
      key: 'date',
      render: (val) => formatDateOnly(val),
    },
    {
      title: 'Check-In',
      dataIndex: 'checkIn',
      key: 'checkIn',
      render: (val) => (val ? formatTimestamp(val) : <Tag>Not Punched</Tag>),
    },
    {
      title: 'Check-Out',
      dataIndex: 'checkOut',
      key: 'checkOut',
      render: (val, r) =>
        val ? (
          formatTimestamp(val)
        ) : r.status === 'LEAVE' || r.status === 'HOLIDAY' ? (
          <Tag>—</Tag>
        ) : (
          <Tag color="warning">Open (Unclosed)</Tag>
        ),
    },
    {
      title: 'Working Hours',
      dataIndex: 'workingMinutes',
      key: 'workingMinutes',
      render: (val) => (
        <Text strong style={{ color: val > 0 ? '#1890ff' : '#888' }}>
          {formatWorkingDuration(val)}
        </Text>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string, r) => {
        let color = 'default';
        if (status === 'PRESENT') color = 'success';
        if (status === 'LATE') color = 'warning';
        if (status === 'EARLY_LEAVE') color = 'orange';
        if (status === 'ABSENT') color = 'error';
        if (status === 'LEAVE') color = 'purple';
        if (status === 'HOLIDAY') color = 'cyan';
        return (
          <Space wrap size={4}>
            <Tag color={color}>{status}</Tag>
            {r.lateMinutes > 0 && (
              <Tag color="volcano">{r.lateMinutes}m Late</Tag>
            )}
            {r.earlyDeparture > 0 && (
              <Tag color="orange">{r.earlyDeparture}m Early</Tag>
            )}
          </Space>
        );
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, r) => (
        <Space>
          <Button
            size="small"
            icon={<EyeOutlined />}
            onClick={() => setDetailItem({ type: 'ATTENDANCE', data: r })}
          >
            Details
          </Button>
          <Button
            size="small"
            icon={<AuditOutlined />}
            onClick={() => {
              setSelectedRecordForCorrection(r);
              setCorrectionModalOpen(true);
            }}
          >
            Correct
          </Button>
        </Space>
      ),
    },
  ];

  const shiftColumns: ColumnsType<Shift> = [
    {
      title: 'Shift Name',
      dataIndex: 'name',
      key: 'name',
      render: (val) => <strong>{val}</strong>,
    },
    {
      title: 'Scheduled Hours',
      key: 'hours',
      render: (_, r) => `${r.startTime} — ${r.endTime}`,
    },
    {
      title: 'Break Duration',
      dataIndex: 'breakDuration',
      key: 'breakDuration',
      render: (val) => `${val} minutes`,
    },
    {
      title: 'Working Days',
      dataIndex: 'workingDays',
      key: 'workingDays',
      render: (val: string) => {
        const dayMap: Record<string, string> = {
          '0': 'Sun',
          '1': 'Mon',
          '2': 'Tue',
          '3': 'Wed',
          '4': 'Thu',
          '5': 'Fri',
          '6': 'Sat',
          '7': 'Sun',
        };
        const days = val
          ? val
              .split(',')
              .map((d) => dayMap[d.trim()] || d)
              .join(', ')
          : '—';
        return <Tag color="blue">{days}</Tag>;
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, r) => (
        <Button
          size="small"
          icon={<EyeOutlined />}
          onClick={() => setDetailItem({ type: 'SHIFT', data: r })}
        >
          Details
        </Button>
      ),
    },
  ];

  const employeeShiftColumns: ColumnsType<EmployeeShift> = [
    {
      title: 'Employee',
      key: 'employee',
      render: (_, r) => renderEmployeeCell(r.employee, r.employeeId),
    },
    {
      title: 'Assigned Shift',
      key: 'shift',
      render: (_, r) => (
        <Tag color="cyan">{r.shift?.name || `Shift #${r.shiftId}`}</Tag>
      ),
    },
    {
      title: 'Shift Timings',
      key: 'timings',
      render: (_, r) =>
        r.shift ? `${r.shift.startTime} — ${r.shift.endTime}` : '—',
    },
    {
      title: `Effective Start (${DOCUMENTED_TIMEZONE})`,
      dataIndex: 'startDate',
      key: 'startDate',
      render: (val) => formatDateOnly(val),
    },
    {
      title: 'Effective End',
      dataIndex: 'endDate',
      key: 'endDate',
      render: (val) =>
        val ? formatDateOnly(val) : <Tag color="green">Ongoing Active</Tag>,
    },
  ];

  const renderStatusBadge = (status: string) => {
    let color = 'default';
    if (status === 'APPROVED') color = 'success';
    if (status === 'REJECTED') color = 'error';
    if (status === 'SUBMITTED') color = 'processing';
    return <Tag color={color}>{status}</Tag>;
  };

  const leaveColumns: ColumnsType<LeaveRequest> = [
    {
      title: 'Employee',
      key: 'employee',
      width: 180,
      render: (_, r) => renderEmployeeCell(r.employee, r.employeeId),
    },
    {
      title: 'Leave Type',
      key: 'leaveType',
      width: 140,
      render: (_, r) => (
        <Tag color="purple">
          {r.leaveType?.name || `Type #${r.leaveTypeId}`}
        </Tag>
      ),
    },
    {
      title: 'Period (UTC)',
      key: 'period',
      width: 210,
      render: (_, r) =>
        `${formatDateOnly(r.startDate)} — ${formatDateOnly(r.endDate)}`,
    },
    {
      title: 'Reason',
      dataIndex: 'reason',
      key: 'reason',
      ellipsis: true,
      width: 200,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 110,
      render: renderStatusBadge,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 250,
      render: (_, r) => {
        const isSelf = r.employee?.userId === currentUserId;
        const isProcessing = processingId === `leave-${r.id}`;

        if (r.status !== 'SUBMITTED') {
          return (
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => setDetailItem({ type: 'LEAVE', data: r })}
            >
              Details
            </Button>
          );
        }

        if (isSelf) {
          return (
            <Tooltip title="Self-approval is blocked. Another authorized HR officer must review.">
              <Button size="small" disabled>
                Self-Approval Blocked
              </Button>
            </Tooltip>
          );
        }

        return (
          <Space wrap size={4}>
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => setDetailItem({ type: 'LEAVE', data: r })}
            >
              Details
            </Button>
            <Popconfirm
              title="Approve Leave Request"
              description="Are you sure you want to approve this leave request? Working days will be deducted from leave balance and marked in attendance."
              onConfirm={() =>
                leaveStatusMutation.mutate({ id: r.id, status: 'APPROVED' })
              }
              okText="Approve"
              cancelText="Cancel"
              disabled={!!processingId}
            >
              <Button
                size="small"
                type="primary"
                icon={<CheckOutlined />}
                loading={isProcessing}
                disabled={!!processingId}
              >
                Approve
              </Button>
            </Popconfirm>
            <Popconfirm
              title="Reject Leave Request"
              description="Are you sure you want to reject this leave request?"
              onConfirm={() =>
                leaveStatusMutation.mutate({ id: r.id, status: 'REJECTED' })
              }
              okText="Reject"
              cancelText="Cancel"
              disabled={!!processingId}
            >
              <Button
                size="small"
                danger
                icon={<CloseOutlined />}
                loading={isProcessing}
                disabled={!!processingId}
              >
                Reject
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  const overtimeColumns: ColumnsType<OvertimeRequest> = [
    {
      title: 'Employee',
      key: 'employee',
      render: (_, r) => renderEmployeeCell(r.employee, r.employeeId),
    },
    {
      title: `Date (${DOCUMENTED_TIMEZONE})`,
      dataIndex: 'date',
      key: 'date',
      render: (val) => formatDateOnly(val),
    },
    {
      title: 'Requested Hours',
      dataIndex: 'hours',
      key: 'hours',
      render: (val) => <strong>{val} hrs</strong>,
    },
    {
      title: 'Reason',
      dataIndex: 'reason',
      key: 'reason',
      ellipsis: true,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: renderStatusBadge,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 250,
      render: (_, r) => {
        const isSelf = r.employee?.userId === currentUserId;
        const isProcessing = processingId === `overtime-${r.id}`;

        if (r.status !== 'SUBMITTED') {
          return (
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => setDetailItem({ type: 'OVERTIME', data: r })}
            >
              Details
            </Button>
          );
        }

        if (isSelf) {
          return (
            <Tooltip title="Self-approval is blocked. Another authorized HR officer must review.">
              <Button size="small" disabled>
                Self-Approval Blocked
              </Button>
            </Tooltip>
          );
        }

        return (
          <Space wrap size={4}>
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => setDetailItem({ type: 'OVERTIME', data: r })}
            >
              Details
            </Button>
            <Popconfirm
              title="Approve Overtime Request"
              description="Are you sure you want to approve this overtime request?"
              onConfirm={() =>
                overtimeStatusMutation.mutate({ id: r.id, status: 'APPROVED' })
              }
              okText="Approve"
              cancelText="Cancel"
              disabled={!!processingId}
            >
              <Button
                size="small"
                type="primary"
                icon={<CheckOutlined />}
                loading={isProcessing}
                disabled={!!processingId}
              >
                Approve
              </Button>
            </Popconfirm>
            <Popconfirm
              title="Reject Overtime Request"
              description="Are you sure you want to reject this overtime request?"
              onConfirm={() =>
                overtimeStatusMutation.mutate({ id: r.id, status: 'REJECTED' })
              }
              okText="Reject"
              cancelText="Cancel"
              disabled={!!processingId}
            >
              <Button
                size="small"
                danger
                icon={<CloseOutlined />}
                loading={isProcessing}
                disabled={!!processingId}
              >
                Reject
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  const timesheetColumns: ColumnsType<Timesheet> = [
    {
      title: 'Employee',
      key: 'employee',
      render: (_, r) => renderEmployeeCell(r.employee, r.employeeId),
    },
    {
      title: 'Period Range',
      key: 'period',
      render: (_, r) =>
        `${formatDateOnly(r.startDate)} — ${formatDateOnly(r.endDate)}`,
    },
    {
      title: 'Regular Hours',
      dataIndex: 'regularHours',
      key: 'regularHours',
      render: (val) => `${val} hrs`,
    },
    {
      title: 'Paid Leave Hours',
      dataIndex: 'leaveHours',
      key: 'leaveHours',
      render: (val?: number) => `${val ?? 0} hrs`,
    },
    {
      title: 'Overtime Hours',
      dataIndex: 'overtimeHours',
      key: 'overtimeHours',
      render: (val) => (
        <span style={{ color: val > 0 ? '#fa8c16' : undefined }}>
          {val} hrs
        </span>
      ),
    },
    {
      title: 'Total Official Hours',
      dataIndex: 'totalHours',
      key: 'totalHours',
      render: (val) => <strong style={{ color: '#1677ff' }}>{val} hrs</strong>,
    },
    {
      title: 'Source of Truth',
      key: 'source',
      render: () => <Tag color="blue">Server Computed</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, r) => (
        <Button
          size="small"
          icon={<EyeOutlined />}
          onClick={() => setDetailItem({ type: 'TIMESHEET', data: r })}
        >
          Details
        </Button>
      ),
    },
  ];

  const auditColumns: ColumnsType<any> = [
    {
      title: 'Timestamp (UTC)',
      dataIndex: 'timestamp',
      key: 'timestamp',
      render: (val) => formatTimestamp(val),
    },
    {
      title: 'Action',
      dataIndex: 'action',
      key: 'action',
      render: (val: string) => <Tag color="geekblue">{val}</Tag>,
    },
    {
      title: 'Actor',
      key: 'actor',
      render: (_, r) => r.user?.email || `User ID: ${r.actorId ?? 'System'}`,
    },
    {
      title: 'Entity',
      key: 'entity',
      render: (_, r) => `${r.entityType || 'Record'} #${r.entityId || '—'}`,
    },
    {
      title: 'Changes',
      key: 'details',
      ellipsis: true,
      render: (_, r) => (
        <code style={{ fontSize: 11 }}>
          {r.newValues ? JSON.stringify(r.newValues) : '—'}
        </code>
      ),
    },
  ];

  // ================= 4 Streamlined Tabs =================
  const tabItems = [
    {
      key: 'records',
      label: (
        <span>
          <FieldTimeOutlined /> Attendance & Corrections{' '}
          {exceptionRecords.length > 0 && (
            <Badge count={exceptionRecords.length} size="small" />
          )}
        </span>
      ),
      children: (
        <div>
          <Card size="small" style={{ marginBottom: 16 }}>
            <Row gutter={[16, 8]} align="middle" justify="space-between">
              <Col xs={24} md={16}>
                <Space wrap>
                  <Segmented
                    value={recordScope}
                    onChange={(val) =>
                      setRecordScope(val as 'ALL' | 'EXCEPTIONS')
                    }
                    options={[
                      {
                        label: `All Records (${attendances.length})`,
                        value: 'ALL',
                      },
                      {
                        label: `Exceptions (${exceptionRecords.length})`,
                        value: 'EXCEPTIONS',
                      },
                    ]}
                  />
                  <Select
                    allowClear
                    placeholder="Filter by Employee..."
                    style={{ width: 210 }}
                    value={selectedEmployeeId}
                    onChange={(val) => setSelectedEmployeeId(val)}
                  >
                    {employees.map((emp) => (
                      <Select.Option key={emp.id} value={emp.id}>
                        {emp.employeeId} - {emp.firstName} {emp.lastName}
                      </Select.Option>
                    ))}
                  </Select>
                  <Select
                    allowClear
                    placeholder="Filter by Status..."
                    style={{ width: 150 }}
                    value={selectedStatus}
                    onChange={(val) => setSelectedStatus(val)}
                  >
                    <Select.Option value="PRESENT">PRESENT</Select.Option>
                    <Select.Option value="LATE">LATE</Select.Option>
                    <Select.Option value="EARLY_LEAVE">EARLY_LEAVE</Select.Option>
                    <Select.Option value="ABSENT">ABSENT</Select.Option>
                    <Select.Option value="LEAVE">LEAVE</Select.Option>
                    <Select.Option value="HOLIDAY">HOLIDAY</Select.Option>
                  </Select>
                  {(selectedEmployeeId || selectedStatus) && (
                    <Button
                      onClick={() => {
                        setSelectedEmployeeId(undefined);
                        setSelectedStatus(undefined);
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </Space>
              </Col>
              <Col>
                <Text type="secondary" style={{ fontSize: 12 }}>
                  Employees clock in/out from the Employee Portal; HR reviews and
                  edits exceptions here.
                </Text>
              </Col>
            </Row>
          </Card>

          <Table
            columns={attendanceColumns}
            dataSource={visibleAttendances}
            rowKey="id"
            loading={loadingAttendances}
            pagination={{ pageSize: 10 }}
            bordered
            locale={{
              emptyText: (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="No attendance records match the selected filters"
                />
              ),
            }}
          />
        </div>
      ),
    },
    {
      key: 'requests',
      label: (
        <span>
          <CalendarOutlined /> Leave & Overtime{' '}
          {pendingLeavesCount + pendingOvertimeCount > 0 && (
            <Badge
              count={pendingLeavesCount + pendingOvertimeCount}
              size="small"
            />
          )}
        </span>
      ),
      children: (
        <Space direction="vertical" size={24} style={{ width: '100%' }}>
          {/* Leave Requests Section */}
          <div>
            <Row
              justify="space-between"
              align="middle"
              style={{ marginBottom: 12 }}
            >
              <Col>
                <Title level={5} style={{ margin: 0 }}>
                  Leave Requests & Approvals ({leaveRequests.length})
                </Title>
              </Col>
              <Col>
                <Space>
                  <Button
                    icon={<SettingOutlined />}
                    onClick={() => setManageLeaveTypesOpen(true)}
                  >
                    Manage Leave Types
                  </Button>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => setCreateLeaveOpen(true)}
                  >
                    Submit Leave Request
                  </Button>
                </Space>
              </Col>
            </Row>
            <Table
              columns={leaveColumns}
              dataSource={leaveRequests}
              rowKey="id"
              loading={loadingLeaves}
              pagination={{ pageSize: 8 }}
              bordered
            />
          </div>

          {/* Overtime Requests Section */}
          <div>
            <Row
              justify="space-between"
              align="middle"
              style={{ marginBottom: 12 }}
            >
              <Col>
                <Title level={5} style={{ margin: 0 }}>
                  Overtime Requests & Approvals ({overtimeRequests.length})
                </Title>
              </Col>
              <Col>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setCreateOvertimeOpen(true)}
                >
                  Submit Overtime Request
                </Button>
              </Col>
            </Row>
            <Table
              columns={overtimeColumns}
              dataSource={overtimeRequests}
              rowKey="id"
              loading={loadingOvertime}
              pagination={{ pageSize: 8 }}
              bordered
            />
          </div>
        </Space>
      ),
    },
    {
      key: 'shifts',
      label: (
        <span>
          <ScheduleOutlined /> Shifts & Holidays
        </span>
      ),
      children: (
        <Space direction="vertical" size={24} style={{ width: '100%' }}>
          <div>
            <Row
              justify="space-between"
              align="middle"
              style={{ marginBottom: 12 }}
            >
              <Col>
                <Title level={5} style={{ margin: 0 }}>
                  Shift Templates ({shifts.length})
                </Title>
              </Col>
              <Col>
                <Space>
                  <Button
                    icon={<UserSwitchOutlined />}
                    onClick={() => setAssignShiftOpen(true)}
                  >
                    Assign Shift
                  </Button>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => setCreateShiftOpen(true)}
                  >
                    Create Shift
                  </Button>
                </Space>
              </Col>
            </Row>
            <Table
              columns={shiftColumns}
              dataSource={shifts}
              rowKey="id"
              loading={loadingShifts}
              pagination={false}
              bordered
            />
          </div>

          <div>
            <Title level={5} style={{ marginBottom: 12 }}>
              Staff Shift Assignments ({employeeShifts.length})
            </Title>
            <Table
              columns={employeeShiftColumns}
              dataSource={employeeShifts}
              rowKey="id"
              loading={loadingEmpShifts}
              pagination={{ pageSize: 8 }}
              bordered
            />
          </div>

          <div>
            <Row
              justify="space-between"
              align="middle"
              style={{ marginBottom: 12 }}
            >
              <Col>
                <Title level={5} style={{ margin: 0 }}>
                  Company Holidays ({holidays.length})
                </Title>
              </Col>
              <Col>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setCreateHolidayOpen(true)}
                >
                  Add Holiday
                </Button>
              </Col>
            </Row>
            <Table
              dataSource={holidays}
              rowKey="id"
              loading={loadingHolidays}
              pagination={{ pageSize: 8 }}
              bordered
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description="No company holidays configured yet"
                  />
                ),
              }}
              columns={[
                {
                  title: 'Holiday Name',
                  dataIndex: 'name',
                  key: 'name',
                  render: (val: string) => <strong>{val}</strong>,
                },
                {
                  title: `Date (${DOCUMENTED_TIMEZONE})`,
                  dataIndex: 'date',
                  key: 'date',
                  render: (val: string) => formatDateOnly(val),
                },
                {
                  title: 'Actions',
                  key: 'actions',
                  width: 120,
                  render: (_, h: Holiday) => (
                    <Popconfirm
                      title="Delete Holiday"
                      description="Remove this holiday from working-day calculations?"
                      onConfirm={() => deleteHolidayMutation.mutate(h.id)}
                    >
                      <Button size="small" danger icon={<DeleteOutlined />}>
                        Remove
                      </Button>
                    </Popconfirm>
                  ),
                },
              ]}
            />
          </div>
        </Space>
      ),
    },
    {
      key: 'timesheets',
      label: (
        <span>
          <FileTextOutlined /> Timesheets & Reports
        </span>
      ),
      children: (
        <Space direction="vertical" size={24} style={{ width: '100%' }}>
          {/* Timesheets Section */}
          <div>
            <Row
              justify="space-between"
              align="middle"
              style={{ marginBottom: 12 }}
            >
              <Col>
                <Title level={5} style={{ margin: 0 }}>
                  Official Timesheets ({timesheets.length})
                </Title>
              </Col>
              <Col>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setGenerateTimesheetOpen(true)}
                >
                  Generate Timesheet
                </Button>
              </Col>
            </Row>
            <Table
              columns={timesheetColumns}
              dataSource={timesheets}
              rowKey="id"
              loading={loadingTimesheets}
              pagination={{ pageSize: 10 }}
              bordered
            />
          </div>

          {/* Reports Summary */}
          <Card
            title={
              <Space>
                <BarChartOutlined />
                <span>Attendance Summary Report</span>
              </Space>
            }
            extra={
              <Select
                allowClear
                placeholder="Filter by Department..."
                style={{ width: 220 }}
                value={selectedDepartmentId}
                onChange={(val) => setSelectedDepartmentId(val)}
              >
                {departments.map((d) => (
                  <Select.Option key={d.id} value={d.id}>
                    {d.name}
                  </Select.Option>
                ))}
              </Select>
            }
            loading={loadingReport}
          >
            {reportData && (
              <Row gutter={[16, 16]}>
                <Col xs={24} md={8}>
                  <Statistic
                    title="Total Approved Overtime"
                    value={reportData.totalOvertimeHours || 0}
                    suffix="hours"
                    valueStyle={{ color: '#fa8c16', fontWeight: 600 }}
                  />
                </Col>
                <Col xs={24} md={8}>
                  <Text strong style={{ display: 'block', marginBottom: 8 }}>
                    Attendance by Status
                  </Text>
                  <Space wrap>
                    {Object.entries(reportData.attendance || {}).map(
                      ([status, count]) => (
                        <Tag key={status} color="blue">
                          {status}: {String(count)}
                        </Tag>
                      ),
                    )}
                  </Space>
                </Col>
                <Col xs={24} md={8}>
                  <Text strong style={{ display: 'block', marginBottom: 8 }}>
                    Leaves by Status
                  </Text>
                  <Space wrap>
                    {Object.entries(reportData.leaves || {}).map(
                      ([status, count]) => (
                        <Tag key={status} color="purple">
                          {status}: {String(count)}
                        </Tag>
                      ),
                    )}
                  </Space>
                </Col>
              </Row>
            )}
          </Card>

          {/* Audit Trail */}
          <Card
            title={
              <Space>
                <HistoryOutlined />
                <span>System Audit Trail (Attendance Module)</span>
              </Space>
            }
          >
            <Table
              columns={auditColumns}
              dataSource={auditLogData?.logs || []}
              rowKey="id"
              loading={loadingAudit}
              pagination={{ pageSize: 10 }}
              bordered
            />
          </Card>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: '0 0 24px 0' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 16,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <Title level={4} style={{ margin: 0 }}>
            <ClockCircleOutlined style={{ marginRight: 8, color: '#1890ff' }} />
            Attendance Management
          </Title>
          <Space style={{ marginTop: 4 }}>
            <Text type="secondary">
              Unified HR desk for attendance monitoring, leave & overtime
              approvals, shifts, holidays, and payroll timesheets
            </Text>
            <Tag color="geekblue" variant="filled">
              Documented Timezone: {DOCUMENTED_TIMEZONE}
            </Tag>
          </Space>
        </div>
        <Space wrap>
          <Button icon={<ReloadOutlined />} onClick={handleRefetchAll}>
            Refresh
          </Button>
        </Space>
      </div>

      {/* Compact Always-Visible KPI Strip */}
      <Row gutter={[12, 12]} style={{ marginBottom: 16 }}>
        <Col xs={12} sm={8} lg={4}>
          <Card
            size="small"
            hoverable
            onClick={() => {
              setActiveTab('records');
              setRecordScope('ALL');
            }}
          >
            <Statistic
              title="Today's Punches"
              value={todayPresentCount}
              valueStyle={{ color: '#1890ff', fontWeight: 600 }}
              prefix={<FieldTimeOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Card
            size="small"
            hoverable
            onClick={() => {
              setActiveTab('records');
              setRecordScope('EXCEPTIONS');
            }}
          >
            <Statistic
              title="Late Arrivals"
              value={lateArrivalsCount}
              valueStyle={{
                color: lateArrivalsCount > 0 ? '#fa8c16' : '#52c41a',
                fontWeight: 600,
              }}
              prefix={<ExclamationCircleOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Card
            size="small"
            hoverable
            onClick={() => {
              setActiveTab('records');
              setRecordScope('EXCEPTIONS');
            }}
          >
            <Statistic
              title="Missing Check-Out"
              value={missingCheckOutCount}
              valueStyle={{
                color: missingCheckOutCount > 0 ? '#ff4d4f' : '#52c41a',
                fontWeight: 600,
              }}
              prefix={<WarningOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Card size="small" hoverable onClick={() => setActiveTab('shifts')}>
            <Statistic
              title="Configured Shifts"
              value={shifts.length}
              valueStyle={{ color: '#722ed1', fontWeight: 600 }}
              prefix={<ScheduleOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Card size="small" hoverable onClick={() => setActiveTab('requests')}>
            <Statistic
              title="Pending Leaves"
              value={pendingLeavesCount}
              valueStyle={{
                color: pendingLeavesCount > 0 ? '#13c2c2' : '#888',
                fontWeight: 600,
              }}
              prefix={<CalendarOutlined />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={8} lg={4}>
          <Card size="small" hoverable onClick={() => setActiveTab('requests')}>
            <Statistic
              title="Pending Overtime"
              value={pendingOvertimeCount}
              valueStyle={{
                color: pendingOvertimeCount > 0 ? '#eb2f96' : '#888',
                fontWeight: 600,
              }}
              prefix={<FieldTimeOutlined />}
            />
          </Card>
        </Col>
      </Row>

      {/* Main 4-Tab Container */}
      <Card bordered>
        <Tabs
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key)}
          items={tabItems}
          destroyInactiveTabPane={false}
        />
      </Card>

      {/* Modals & Drawers */}
      <AttendanceCorrectionModal
        open={correctionModalOpen}
        onClose={() => {
          setCorrectionModalOpen(false);
          setSelectedRecordForCorrection(null);
        }}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['attendance-records'] });
          queryClient.invalidateQueries({
            queryKey: ['attendance-audit-logs'],
          });
        }}
        employees={employees}
        selectedRecord={selectedRecordForCorrection}
      />

      <CreateShiftModal
        open={createShiftOpen}
        onClose={() => setCreateShiftOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['shifts-list'] });
        }}
      />

      <AssignShiftModal
        open={assignShiftOpen}
        onClose={() => setAssignShiftOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['employee-shifts-list'] });
        }}
        employees={employees}
        shifts={shifts}
      />

      <CreateLeaveModal
        open={createLeaveOpen}
        onClose={() => setCreateLeaveOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['leave-requests-list'] });
        }}
        employees={employees}
        leaveTypes={leaveTypes}
      />

      <ManageLeaveTypesModal
        open={manageLeaveTypesOpen}
        onClose={() => setManageLeaveTypesOpen(false)}
        leaveTypes={leaveTypes}
      />

      <CreateOvertimeModal
        open={createOvertimeOpen}
        onClose={() => setCreateOvertimeOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({
            queryKey: ['overtime-requests-list'],
          });
        }}
        employees={employees}
      />

      <GenerateTimesheetModal
        open={generateTimesheetOpen}
        onClose={() => setGenerateTimesheetOpen(false)}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['timesheets-list'] });
        }}
        employees={employees}
      />

      <Modal
        title="Add Company Holiday"
        open={createHolidayOpen}
        onCancel={() => {
          setCreateHolidayOpen(false);
          holidayForm.resetFields();
        }}
        onOk={() => holidayForm.submit()}
        confirmLoading={createHolidayMutation.isPending}
        okText="Add Holiday"
        destroyOnHidden
      >
        <Form
          form={holidayForm}
          layout="vertical"
          onFinish={(values) => createHolidayMutation.mutate(values)}
        >
          <Form.Item
            name="name"
            label="Holiday Name"
            rules={[{ required: true, message: 'Holiday name is required' }]}
          >
            <Input placeholder="e.g. National Day" />
          </Form.Item>
          <Form.Item
            name="date"
            label="Date"
            rules={[{ required: true, message: 'Date is required' }]}
          >
            <DatePicker style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>

      <AttendanceDetailDrawer
        open={!!detailItem}
        onClose={() => setDetailItem(null)}
        item={detailItem}
      />
    </div>
  );
};
