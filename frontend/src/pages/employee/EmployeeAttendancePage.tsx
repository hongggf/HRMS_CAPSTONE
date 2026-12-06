import React, { useState, useMemo, useEffect } from 'react';
import {
  Card,
  Row,
  Col,
  Statistic,
  Button,
  Table,
  Tag,
  Typography,
  Space,
  Select,
  DatePicker,
  Alert,
  Empty,
  Spin,
  message,
  Descriptions,
  Badge,
  theme,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ClockCircleOutlined,
  CheckCircleOutlined,
  CalendarOutlined,
  FieldTimeOutlined,
  LoginOutlined,
  LogoutOutlined,
  ReloadOutlined,
  ExclamationCircleOutlined,
  ScheduleOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';

import { attendanceApi } from '../../api/attendance';
import { employeeApi } from '../../api/employee';
import { AttendanceRecord, EmployeeShift, AttendanceStatus, Timesheet } from '../../types/attendance';
import { normalizeApiError } from '../../api/client';
import { formatDateOnly } from '../../utils/dateUtils';

dayjs.extend(duration);

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

export const EmployeeAttendancePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { token } = theme.useToken();

  const [currentTime, setCurrentTime] = useState<dayjs.Dayjs>(dayjs());
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs | null, dayjs.Dayjs | null] | null>(null);

  // Live clock ticker
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(dayjs()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 1. Fetch authenticated employee profile
  const { data: profile, isLoading: isProfileLoading } = useQuery({
    queryKey: ['my-profile'],
    queryFn: employeeApi.getMyProfile,
    staleTime: 60000,
  });

  // 2. Fetch employee attendance records
  const {
    data: attendances = [],
    isLoading: isAttendanceLoading,
    refetch: refetchAttendance,
    isFetching,
  } = useQuery<AttendanceRecord[]>({
    queryKey: ['my-attendance', profile?.id],
    queryFn: () => attendanceApi.getMyAttendance(),
    enabled: !!profile?.id,
  });

  // 3. Fetch employee assigned shifts
  const { data: shifts = [], isLoading: isShiftsLoading } = useQuery<EmployeeShift[]>({
    queryKey: ['my-shifts', profile?.id],
    queryFn: () => attendanceApi.getMyShifts(),
    enabled: !!profile?.id,
  });

  // 4. Fetch employee timesheets
  const { data: myTimesheets = [] } = useQuery<Timesheet[]>({
    queryKey: ['my-timesheets', profile?.id],
    queryFn: () =>
      attendanceApi.getMyTimesheets ? attendanceApi.getMyTimesheets() : Promise.resolve([]),
    enabled: !!profile?.id,
  });

  // Determine current active shift (supports object or array from /employees/me/shifts)
  const currentShift = useMemo(() => {
    if (!shifts) return null;
    if (Array.isArray(shifts)) {
      return shifts.length > 0 ? shifts[0].shift || null : null;
    }
    return (shifts as EmployeeShift).shift || null;
  }, [shifts]);

  // Today's attendance record in UTC (or any active unclosed punch)
  const todayUtcStr = new Date().toISOString().split('T')[0];
  const todayRecord = useMemo(() => {
    return (
      attendances.find((a) => formatDateOnly(a.date) === todayUtcStr) ||
      attendances.find((a) => a.checkIn && !a.checkOut)
    );
  }, [attendances, todayUtcStr]);

  // Check-In Mutation (server-timestamped)
  const checkInMutation = useMutation({
    mutationFn: async () => {
      if (!profile) throw new Error('Employee profile not loaded');
      return attendanceApi.checkIn({
        employeeId: profile.id,
      });
    },
    onSuccess: () => {
      message.success('Check-in successful! Have a productive day.');
      queryClient.invalidateQueries({ queryKey: ['my-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['employee-dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err: any) => {
      message.error(normalizeApiError(err).message || 'Failed to check in');
    },
  });

  // Check-Out Mutation (server-timestamped)
  const checkOutMutation = useMutation({
    mutationFn: async () => {
      if (!profile) throw new Error('Employee profile not loaded');
      return attendanceApi.checkOut(todayRecord?.id, {
        employeeId: profile.id,
      });
    },
    onSuccess: (data) => {
      message.success(`Checked out successfully! Total working minutes: ${data.workingMinutes || 0}`);
      queryClient.invalidateQueries({ queryKey: ['my-attendance'] });
      queryClient.invalidateQueries({ queryKey: ['my-timesheets'] });
      queryClient.invalidateQueries({ queryKey: ['employee-dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err: any) => {
      message.error(normalizeApiError(err).message || 'Failed to check out');
    },
  });

  // Filtered attendance records
  const filteredAttendances = useMemo(() => {
    return attendances.filter((record) => {
      if (statusFilter !== 'ALL' && record.status !== statusFilter) {
        return false;
      }
      if (dateRange && dateRange[0] && dateRange[1]) {
        const recordDate = dayjs(record.date);
        if (recordDate.isBefore(dateRange[0], 'day') || recordDate.isAfter(dateRange[1], 'day')) {
          return false;
        }
      }
      return true;
    });
  }, [attendances, statusFilter, dateRange]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const presentCount = attendances.filter((a) => a.status === 'PRESENT' || a.status === 'LATE').length;
    const lateCount = attendances.filter((a) => (a.lateMinutes && a.lateMinutes > 0) || a.status === 'LATE').length;
    const totalMinutes = attendances.reduce((acc, a) => acc + (a.workingMinutes || 0), 0);
    const totalHours = (totalMinutes / 60).toFixed(1);

    return {
      presentCount,
      lateCount,
      totalHours,
      totalRecords: attendances.length,
    };
  }, [attendances]);

  // Status Badge Helper
  const renderStatusTag = (status: AttendanceStatus) => {
    switch (status) {
      case 'PRESENT':
        return <Tag color="success">PRESENT</Tag>;
      case 'LATE':
        return <Tag color="warning">LATE</Tag>;
      case 'ABSENT':
        return <Tag color="error">ABSENT</Tag>;
      case 'EARLY_LEAVE':
        return <Tag color="orange">EARLY LEAVE</Tag>;
      case 'LEAVE':
        return <Tag color="blue">ON LEAVE</Tag>;
      case 'HOLIDAY':
        return <Tag color="purple">HOLIDAY</Tag>;
      case 'WEEKEND':
        return <Tag>WEEKEND</Tag>;
      default:
        return <Tag>{status}</Tag>;
    }
  };

  const columns: ColumnsType<AttendanceRecord> = [
    {
      title: 'Date',
      dataIndex: 'date',
      key: 'date',
      render: (date: string) => (
        <Space direction="vertical" size={0}>
          <Text strong>{dayjs(date).format('ddd, MMM DD, YYYY')}</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {dayjs(date).format('YYYY-MM-DD')}
          </Text>
        </Space>
      ),
      sorter: (a, b) => dayjs(a.date).valueOf() - dayjs(b.date).valueOf(),
      defaultSortOrder: 'descend',
    },
    {
      title: 'Check-In',
      dataIndex: 'checkIn',
      key: 'checkIn',
      render: (time: string | null) =>
        time ? (
          <Space>
            <ClockCircleOutlined style={{ color: token.colorSuccess }} />
            <Text>{dayjs(time).format('hh:mm A')}</Text>
          </Space>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Check-Out',
      dataIndex: 'checkOut',
      key: 'checkOut',
      render: (time: string | null) =>
        time ? (
          <Space>
            <ClockCircleOutlined style={{ color: token.colorWarning }} />
            <Text>{dayjs(time).format('hh:mm A')}</Text>
          </Space>
        ) : (
          <Text type="secondary">—</Text>
        ),
    },
    {
      title: 'Working Hours',
      dataIndex: 'workingMinutes',
      key: 'workingMinutes',
      render: (minutes: number) => {
        if (!minutes || minutes <= 0) return <Text type="secondary">—</Text>;
        const hrs = Math.floor(minutes / 60);
        const mins = minutes % 60;
        return (
          <Text strong type={hrs >= 8 ? 'success' : undefined}>
            {hrs}h {mins}m
          </Text>
        );
      },
    },
    {
      title: 'Late / Notes',
      key: 'lateMinutes',
      render: (_: any, record: AttendanceRecord) => {
        const isLate = (record.lateMinutes && record.lateMinutes > 0) || record.status === 'LATE';
        const isEarly = (record.earlyDeparture && record.earlyDeparture > 0) || record.status === 'EARLY_LEAVE';
        const isMissingOut = record.checkIn && !record.checkOut && formatDateOnly(record.date) < todayUtcStr;

        return (
          <Space wrap direction="vertical" size={2}>
            {isLate && (
              <Tag color="warning" icon={<ExclamationCircleOutlined />}>
                Late by {record.lateMinutes || 0} min
              </Tag>
            )}
            {isEarly && (
              <Tag color="orange">
                Early Leave {record.earlyDeparture || 0} min
              </Tag>
            )}
            {isMissingOut && (
              <Tag color="error">
                Missing Check-Out
              </Tag>
            )}
            {!isLate && !isEarly && !isMissingOut && <Text type="secondary">On Time</Text>}
          </Space>
        );
      },
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: AttendanceStatus) => renderStatusTag(status),
    },
  ];

  const isLoading = isProfileLoading || isAttendanceLoading || isShiftsLoading;

  if (isLoading && attendances.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '100px 0' }}>
        <Spin size="large" />
        <div style={{ marginTop: 16 }}>
          <Text type="secondary">Loading your attendance records...</Text>
        </div>
      </div>
    );
  }

  const isCheckedIn = !!todayRecord?.checkIn;
  const isCheckedOut = !!todayRecord?.checkOut;

  return (
    <div style={{ padding: 24, maxWidth: 1400, margin: '0 auto' }}>
      {/* Header */}
      <div style={{ marginBottom: 24, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <Title level={3} style={{ margin: 0 }}>
            My Attendance
          </Title>
          <Text type="secondary">
            Clock in/out, view your working hours, assigned shifts, and attendance history
          </Text>
        </div>
        <Button
          icon={<ReloadOutlined spin={isFetching} />}
          onClick={() => refetchAttendance()}
        >
          Refresh
        </Button>
      </div>

      {/* Clock & Action Card + Shift Details */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        {/* Live Punch Card */}
        <Col xs={24} md={14} lg={15}>
          <Card
            title={
              <Space>
                <FieldTimeOutlined style={{ color: token.colorPrimary }} />
                <span>Daily Punch & Clock</span>
              </Space>
            }
            bordered={false}
            style={{ height: '100%' }}
          >
            <Row gutter={[16, 16]} align="middle">
              <Col xs={24} sm={12}>
                <div style={{ textAlign: 'center', padding: '16px 0' }}>
                  <Text type="secondary" style={{ fontSize: 14, textTransform: 'uppercase', letterSpacing: 1 }}>
                    {currentTime.format('dddd, MMMM DD, YYYY')}
                  </Text>
                  <Title level={1} style={{ margin: '8px 0', fontSize: 38, fontWeight: 700, fontFamily: 'monospace' }}>
                    {currentTime.format('hh:mm:ss A')}
                  </Title>
                  <Space>
                    <Badge
                      status={isCheckedOut ? 'default' : isCheckedIn ? 'success' : 'processing'}
                      text={
                        isCheckedOut
                          ? 'Checked Out for Today'
                          : isCheckedIn
                          ? 'Checked In (Active Shift)'
                          : 'Not Checked In Yet'
                      }
                    />
                  </Space>
                </div>
              </Col>

              <Col xs={24} sm={12}>
                <Space direction="vertical" style={{ width: '100%' }} size={12}>
                  {!isCheckedIn ? (
                    <Button
                      type="primary"
                      size="large"
                      block
                      icon={<LoginOutlined />}
                      loading={checkInMutation.isPending}
                      onClick={() => checkInMutation.mutate()}
                      style={{ height: 48, fontSize: 16, borderRadius: 8 }}
                    >
                      Check In Now
                    </Button>
                  ) : !isCheckedOut ? (
                    <Button
                      type="primary"
                      danger
                      size="large"
                      block
                      icon={<LogoutOutlined />}
                      loading={checkOutMutation.isPending}
                      onClick={() => checkOutMutation.mutate()}
                      style={{ height: 48, fontSize: 16, borderRadius: 8 }}
                    >
                      Check Out Now
                    </Button>
                  ) : (
                    <Alert
                      type="success"
                      message="Attendance Completed"
                      description={`You completed your working shift today. Worked ${(
                        (todayRecord.workingMinutes || 0) / 60
                      ).toFixed(1)} hours.`}
                      showIcon
                    />
                  )}

                  {todayRecord?.checkIn && (
                    <Descriptions column={1} size="small" bordered style={{ marginTop: 8 }}>
                      <Descriptions.Item label="Check-In Time">
                        {dayjs(todayRecord.checkIn).format('hh:mm A')}
                      </Descriptions.Item>
                      {todayRecord.checkOut && (
                        <Descriptions.Item label="Check-Out Time">
                          {dayjs(todayRecord.checkOut).format('hh:mm A')}
                        </Descriptions.Item>
                      )}
                      {todayRecord.workingMinutes ? (
                        <Descriptions.Item label="Total Worked">
                          {Math.floor(todayRecord.workingMinutes / 60)}h {todayRecord.workingMinutes % 60}m
                        </Descriptions.Item>
                      ) : null}
                    </Descriptions>
                  )}
                </Space>
              </Col>
            </Row>
          </Card>
        </Col>

        {/* Assigned Shift Card */}
        <Col xs={24} md={10} lg={9}>
          <Card
            title={
              <Space>
                <ScheduleOutlined style={{ color: token.colorPrimary }} />
                <span>Assigned Shift</span>
              </Space>
            }
            bordered={false}
            style={{ height: '100%' }}
          >
            {currentShift ? (
              <Descriptions column={1} size="small" bordered>
                <Descriptions.Item label="Shift Name">
                  <Text strong>{currentShift.name}</Text>
                </Descriptions.Item>
                <Descriptions.Item label="Working Hours">
                  <Tag color="cyan">
                    {currentShift.startTime} - {currentShift.endTime}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Break Duration">
                  {currentShift.breakDuration} minutes
                </Descriptions.Item>
                <Descriptions.Item label="Working Days">
                  {currentShift.workingDays || 'Mon - Fri'}
                </Descriptions.Item>
              </Descriptions>
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No assigned shift found. Standard hours apply."
              />
            )}
          </Card>
        </Col>
      </Row>

      {/* Metrics Row */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={12} sm={6}>
          <Card bordered={false}>
            <Statistic
              title="Total Days Present"
              value={metrics.presentCount}
              prefix={<CheckCircleOutlined style={{ color: token.colorSuccess }} />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card bordered={false}>
            <Statistic
              title="Late Arrivals"
              value={metrics.lateCount}
              prefix={<ExclamationCircleOutlined style={{ color: token.colorWarning }} />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card bordered={false}>
            <Statistic
              title="Total Logged Hours"
              value={metrics.totalHours}
              suffix="hrs"
              prefix={<FieldTimeOutlined style={{ color: token.colorPrimary }} />}
            />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card bordered={false}>
            <Statistic
              title="Total Records"
              value={metrics.totalRecords}
              prefix={<CalendarOutlined style={{ color: token.colorInfo }} />}
            />
          </Card>
        </Col>
      </Row>

      {/* Attendance History Table Card */}
      <Card
        title={
          <Space>
            <CalendarOutlined style={{ color: token.colorPrimary }} />
            <span>Attendance History</span>
          </Space>
        }
        extra={
          <Space wrap>
            <Select
              value={statusFilter}
              onChange={setStatusFilter}
              style={{ width: 150 }}
              options={[
                { label: 'All Statuses', value: 'ALL' },
                { label: 'Present', value: 'PRESENT' },
                { label: 'Late', value: 'LATE' },
                { label: 'Absent', value: 'ABSENT' },
                { label: 'On Leave', value: 'LEAVE' },
              ]}
            />
            <RangePicker
              value={dateRange}
              onChange={(dates) => setDateRange(dates as any)}
              allowClear
            />
          </Space>
        }
        bordered={false}
      >
        <Table
          columns={columns}
          dataSource={filteredAttendances}
          rowKey="id"
          pagination={{ pageSize: 10, showSizeChanger: true }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No attendance records found for this period."
              />
            ),
          }}
        />
      </Card>

      {/* My Timesheets Summary Card */}
      <Card
        title={
          <Space>
            <FieldTimeOutlined style={{ color: token.colorPrimary }} />
            <span>My Timesheets</span>
          </Space>
        }
        bordered={false}
        style={{ marginTop: 24 }}
      >
        <Table
          dataSource={myTimesheets}
          rowKey="id"
          pagination={{ pageSize: 6 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No timesheets generated for your account yet."
              />
            ),
          }}
          columns={[
            {
              title: 'Period',
              key: 'period',
              render: (_: any, ts: Timesheet) =>
                `${formatDateOnly(ts.startDate)} – ${formatDateOnly(ts.endDate)}`,
            },
            {
              title: 'Regular Hours',
              dataIndex: 'regularHours',
              key: 'regularHours',
              render: (v: number) => `${v} hrs`,
            },
            {
              title: 'Paid Leave Hours',
              dataIndex: 'leaveHours',
              key: 'leaveHours',
              render: (v?: number) => `${v ?? 0} hrs`,
            },
            {
              title: 'Overtime Hours',
              dataIndex: 'overtimeHours',
              key: 'overtimeHours',
              render: (v: number) => <Tag color="orange">{v} hrs</Tag>,
            },
            {
              title: 'Total Hours',
              dataIndex: 'totalHours',
              key: 'totalHours',
              render: (v: number) => <Tag color="green">{v} hrs</Tag>,
            },
          ]}
        />
      </Card>
    </div>
  );
};
