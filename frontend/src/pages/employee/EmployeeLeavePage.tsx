import React, { useState, useMemo } from 'react';
import {
  Card,
  Row,
  Col,
  Table,
  Tag,
  Button,
  Modal,
  Form,
  Select,
  DatePicker,
  Input,
  Typography,
  Space,
  Progress,
  Popconfirm,
  Empty,
  Spin,
  Alert,
  message,
  theme,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CalendarOutlined,
  PlusOutlined,
  ClockCircleOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  StopOutlined,
  ReloadOutlined,
  InfoCircleOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';

import { attendanceApi } from '../../api/attendance';
import { employeeApi } from '../../api/employee';
import {
  LeaveBalance,
  LeaveRequest,
  LeaveType,
  RequestStatus,
} from '../../types/attendance';
import { normalizeApiError } from '../../api/client';

const { Title, Text, Paragraph } = Typography;
const { RangePicker } = DatePicker;
const { TextArea } = Input;

export const EmployeeLeavePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { token } = theme.useToken();
  const [form] = Form.useForm();

  const [isApplyModalVisible, setIsApplyModalVisible] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // 1. Fetch authenticated employee profile
  const { data: profile, isLoading: isProfileLoading } = useQuery({
    queryKey: ['my-profile'],
    queryFn: employeeApi.getMyProfile,
    staleTime: 60000,
  });

  // 2. Fetch employee leave balances
  const {
    data: balances = [],
    isLoading: isBalancesLoading,
    refetch: refetchBalances,
  } = useQuery<LeaveBalance[]>({
    queryKey: ['my-leave-balances', profile?.id],
    queryFn: () => attendanceApi.getMyLeaveBalances(),
    enabled: !!profile?.id,
  });

  // 3. Fetch employee leave requests
  const {
    data: leaveRequests = [],
    isLoading: isRequestsLoading,
    refetch: refetchRequests,
    isFetching,
  } = useQuery<LeaveRequest[]>({
    queryKey: ['my-leaves', profile?.id],
    queryFn: () => attendanceApi.getMyLeaveRequests(),
    enabled: !!profile?.id,
  });

  // 4. Fetch available leave types
  const { data: leaveTypes = [], isLoading: isTypesLoading } = useQuery<LeaveType[]>({
    queryKey: ['leave-types'],
    queryFn: () => attendanceApi.getLeaveTypes(),
  });

  // Create Leave Request Mutation
  const applyLeaveMutation = useMutation({
    mutationFn: async (values: any) => {
      if (!profile) throw new Error('Employee profile not loaded');
      const [startDate, endDate] = values.dateRange;
      return attendanceApi.createLeaveRequest({
        employeeId: profile.id,
        leaveTypeId: values.leaveTypeId,
        startDate: dayjs(startDate).format('YYYY-MM-DD'),
        endDate: dayjs(endDate).format('YYYY-MM-DD'),
        reason: values.reason,
      });
    },
    onSuccess: () => {
      message.success('Leave request submitted successfully!');
      setIsApplyModalVisible(false);
      form.resetFields();
      queryClient.invalidateQueries({ queryKey: ['my-leaves'] });
      queryClient.invalidateQueries({ queryKey: ['my-leave-balances'] });
    },
    onError: (err: any) => {
      message.error(normalizeApiError(err).message || 'Failed to submit leave request');
    },
  });

  // Cancel Leave Request Mutation
  const cancelLeaveMutation = useMutation({
    mutationFn: async (id: number) => {
      return attendanceApi.cancelLeaveRequest(id);
    },
    onSuccess: () => {
      message.success('Leave request cancelled successfully.');
      queryClient.invalidateQueries({ queryKey: ['my-leaves'] });
      queryClient.invalidateQueries({ queryKey: ['my-leave-balances'] });
    },
    onError: (err: any) => {
      message.error(normalizeApiError(err).message || 'Failed to cancel leave request');
    },
  });

  // Filtered requests
  const filteredRequests = useMemo(() => {
    if (statusFilter === 'ALL') return leaveRequests;
    return leaveRequests.filter((r) => r.status === statusFilter);
  }, [leaveRequests, statusFilter]);

  // Status Badge Helper
  const renderStatusBadge = (status: RequestStatus) => {
    switch (status) {
      case 'APPROVED':
        return <Tag color="success" icon={<CheckCircleOutlined />}>APPROVED</Tag>;
      case 'SUBMITTED':
        return <Tag color="processing" icon={<ClockCircleOutlined />}>SUBMITTED</Tag>;
      case 'REJECTED':
        return <Tag color="error" icon={<CloseCircleOutlined />}>REJECTED</Tag>;
      case 'CANCELLED':
        return <Tag icon={<StopOutlined />}>CANCELLED</Tag>;
      case 'DRAFT':
        return <Tag>DRAFT</Tag>;
      default:
        return <Tag>{status}</Tag>;
    }
  };

  const columns: ColumnsType<LeaveRequest> = [
    {
      title: 'Leave Type',
      dataIndex: 'leaveType',
      key: 'leaveType',
      render: (lt: LeaveType) => <Text strong>{lt?.name || 'Leave'}</Text>,
    },
    {
      title: 'Date Range',
      key: 'dates',
      render: (_: any, record: LeaveRequest) => (
        <Space direction="vertical" size={0}>
          <Text>
            {dayjs(record.startDate).format('MMM DD, YYYY')} – {dayjs(record.endDate).format('MMM DD, YYYY')}
          </Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {dayjs(record.endDate).diff(dayjs(record.startDate), 'day') + 1} day(s)
          </Text>
        </Space>
      ),
    },
    {
      title: 'Reason',
      dataIndex: 'reason',
      key: 'reason',
      render: (reason: string) => <Paragraph ellipsis={{ rows: 2 }} style={{ margin: 0 }}>{reason}</Paragraph>,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: RequestStatus) => renderStatusBadge(status),
    },
    {
      title: 'Approver',
      key: 'approver',
      render: (_: any, record: LeaveRequest) => (
        record.approver ? (
          <Text type="secondary">{record.approver.email}</Text>
        ) : (
          <Text type="secondary">—</Text>
        )
      ),
    },
    {
      title: 'Applied On',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (date: string) => dayjs(date).format('YYYY-MM-DD'),
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: any, record: LeaveRequest) => {
        const canCancel = record.status === 'SUBMITTED' || record.status === 'DRAFT';
        if (!canCancel) return <Text type="secondary">—</Text>;

        return (
          <Popconfirm
            title="Cancel Leave Request"
            description="Are you sure you want to cancel this pending leave request?"
            onConfirm={() => cancelLeaveMutation.mutate(record.id)}
            okText="Yes, Cancel"
            cancelText="No"
            okButtonProps={{ danger: true, loading: cancelLeaveMutation.isPending }}
          >
            <Button size="small" danger>
              Cancel
            </Button>
          </Popconfirm>
        );
      },
    },
  ];

  const isLoading = isProfileLoading || isBalancesLoading || isRequestsLoading || isTypesLoading;

  if (isLoading && balances.length === 0 && leaveRequests.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '100px 0' }}>
        <Spin size="large" />
        <div style={{ marginTop: 16 }}>
          <Text type="secondary">Loading your leave balances and history...</Text>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: 24, maxWidth: 1400, margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          marginBottom: 24,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <Title level={3} style={{ margin: 0 }}>
            My Leave
          </Title>
          <Text type="secondary">
            View your allocated leave balances, submit requests, and track approval status
          </Text>
        </div>
        <Space wrap>
          <Button
            icon={<ReloadOutlined spin={isFetching} />}
            onClick={() => {
              refetchBalances();
              refetchRequests();
            }}
          >
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => setIsApplyModalVisible(true)}
          >
            Apply for Leave
          </Button>
        </Space>
      </div>

      {/* Leave Balances Cards */}
      <Title level={5} style={{ marginBottom: 12 }}>
        Leave Balances
      </Title>
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        {balances.length > 0 ? (
          balances.map((bal) => {
            const total = bal.balance || 0;
            const used = bal.used || 0;
            const remaining = Math.max(0, total - used);
            const percent = total > 0 ? Math.round((used / total) * 100) : 0;

            return (
              <Col xs={24} sm={12} md={8} lg={6} key={bal.id}>
                <Card bordered={false} hoverable>
                  <Space direction="vertical" style={{ width: '100%' }} size={8}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text strong style={{ fontSize: 16 }}>
                        {bal.leaveType?.name || `Leave Type #${bal.leaveTypeId}`}
                      </Text>
                      <Tag color="blue">{bal.year}</Tag>
                    </div>

                    <div style={{ margin: '8px 0' }}>
                      <Progress
                        percent={percent}
                        status={remaining === 0 ? 'exception' : 'active'}
                        strokeColor={percent > 80 ? token.colorWarning : token.colorPrimary}
                      />
                    </div>

                    <Row gutter={8}>
                      <Col span={8}>
                        <Text type="secondary" style={{ fontSize: 12 }}>Allowed</Text>
                        <div><Text strong>{total}d</Text></div>
                      </Col>
                      <Col span={8}>
                        <Text type="secondary" style={{ fontSize: 12 }}>Used</Text>
                        <div><Text type="warning" strong>{used}d</Text></div>
                      </Col>
                      <Col span={8}>
                        <Text type="secondary" style={{ fontSize: 12 }}>Remaining</Text>
                        <div><Text type="success" strong style={{ fontSize: 16 }}>{remaining}d</Text></div>
                      </Col>
                    </Row>
                  </Space>
                </Card>
              </Col>
            );
          })
        ) : (
          <Col span={24}>
            <Card bordered={false}>
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No leave balances configured for your profile."
              />
            </Card>
          </Col>
        )}
      </Row>

      {/* Leave Requests Table */}
      <Card
        title={
          <Space>
            <CalendarOutlined style={{ color: token.colorPrimary }} />
            <span>Leave Request History</span>
          </Space>
        }
        extra={
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            style={{ width: 150 }}
            options={[
              { label: 'All Statuses', value: 'ALL' },
              { label: 'Submitted', value: 'SUBMITTED' },
              { label: 'Approved', value: 'APPROVED' },
              { label: 'Rejected', value: 'REJECTED' },
              { label: 'Cancelled', value: 'CANCELLED' },
            ]}
          />
        }
        bordered={false}
      >
        <Table
          columns={columns}
          dataSource={filteredRequests}
          rowKey="id"
          pagination={{ pageSize: 10, showSizeChanger: true }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No leave requests submitted yet."
              />
            ),
          }}
        />
      </Card>

      {/* Apply Leave Modal */}
      <Modal
        title="Apply for Leave"
        open={isApplyModalVisible}
        onCancel={() => {
          setIsApplyModalVisible(false);
          form.resetFields();
        }}
        onOk={() => form.submit()}
        okText="Submit Leave Request"
        confirmLoading={applyLeaveMutation.isPending}
        destroyOnClose
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => applyLeaveMutation.mutate(values)}
          initialValues={{
            leaveTypeId: balances[0]?.leaveTypeId || leaveTypes[0]?.id,
          }}
        >
          <Form.Item
            name="leaveTypeId"
            label="Leave Type"
            rules={[{ required: true, message: 'Please select a leave type' }]}
          >
            <Select
              options={
                leaveTypes.map((t) => {
                  const bal = balances.find((b) => b.leaveTypeId === t.id);
                  const rem = bal ? Math.max(0, bal.balance - bal.used) : undefined;
                  return {
                    label: `${t.name}${rem !== undefined ? ` (Available: ${rem} days)` : ''}`,
                    value: t.id,
                  };
                })
              }
            />
          </Form.Item>

          <Form.Item
            name="dateRange"
            label="Leave Duration"
            rules={[{ required: true, message: 'Please select leave dates' }]}
          >
            <RangePicker style={{ width: '100%' }} />
          </Form.Item>

          <Form.Item
            name="reason"
            label="Reason for Leave"
            rules={[
              { required: true, message: 'Please provide a reason' },
              { min: 5, message: 'Reason must be at least 5 characters' },
            ]}
          >
            <TextArea
              rows={4}
              placeholder="Provide a detailed explanation for your leave request..."
            />
          </Form.Item>

          <Alert
            type="info"
            showIcon
            icon={<InfoCircleOutlined />}
            message="Approval Workflow Notice"
            description="Submitted leave requests are forwarded to authorized HR managers for approval. You will receive an in-app notification once reviewed."
          />
        </Form>
      </Modal>
    </div>
  );
};
