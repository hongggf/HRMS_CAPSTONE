import React, { useState } from 'react';
import {
  Modal,
  Table,
  Button,
  Form,
  Input,
  InputNumber,
  Switch,
  Tag,
  Space,
  Card,
  Typography,
  message,
  Row,
  Col,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  PlusOutlined,
  EditOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { attendanceApi } from '../../api/attendance';
import { LeaveType } from '../../types/attendance';
import { normalizeApiError } from '../../api/client';

const { Title, Text } = Typography;
const { TextArea } = Input;

interface ManageLeaveTypesModalProps {
  open: boolean;
  onClose: () => void;
  leaveTypes: LeaveType[];
}

export const ManageLeaveTypesModal: React.FC<ManageLeaveTypesModalProps> = ({
  open,
  onClose,
  leaveTypes,
}) => {
  const queryClient = useQueryClient();
  const [form] = Form.useForm();
  const [editingId, setEditingId] = useState<number | null>(null);

  const resetFormState = () => {
    form.resetFields();
    setEditingId(null);
  };

  const createOrUpdateMutation = useMutation({
    mutationFn: async (values: any) => {
      if (editingId) {
        return attendanceApi.updateLeaveType(editingId, values);
      }
      return attendanceApi.createLeaveType(values);
    },
    onSuccess: (data) => {
      message.success(
        editingId
          ? `Leave type "${data.name}" updated successfully!`
          : `Leave type "${data.name}" created successfully!`
      );
      resetFormState();
      queryClient.invalidateQueries({ queryKey: ['leave-types'] });
      queryClient.invalidateQueries({ queryKey: ['my-leave-balances'] });
    },
    onError: (err: any) => {
      message.error(normalizeApiError(err).message || 'Failed to save leave type');
    },
  });

  const handleEdit = (record: LeaveType) => {
    setEditingId(record.id);
    form.setFieldsValue({
      name: record.name,
      description: record.description,
      daysAllowed: record.daysAllowed,
      isPaid: record.isPaid,
      requiresBalance: record.requiresBalance,
    });
  };

  const columns: ColumnsType<LeaveType> = [
    {
      title: 'Name',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, record: LeaveType) => (
        <Space direction="vertical" size={0}>
          <Text strong>{name}</Text>
          {record.description && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              {record.description}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: 'Days Allowed',
      dataIndex: 'daysAllowed',
      key: 'daysAllowed',
      render: (days: number) => <Text strong>{days} days</Text>,
    },
    {
      title: 'Paid',
      dataIndex: 'isPaid',
      key: 'isPaid',
      render: (isPaid: boolean) =>
        isPaid ? (
          <Tag color="success" icon={<CheckCircleOutlined />}>
            Paid
          </Tag>
        ) : (
          <Tag color="default" icon={<CloseCircleOutlined />}>
            Unpaid
          </Tag>
        ),
    },
    {
      title: 'Requires Balance',
      dataIndex: 'requiresBalance',
      key: 'requiresBalance',
      render: (req: boolean) =>
        req ? <Tag color="blue">Yes</Tag> : <Tag color="default">No</Tag>,
    },
    {
      title: 'Action',
      key: 'action',
      render: (_: any, record: LeaveType) => (
        <Button
          size="small"
          icon={<EditOutlined />}
          onClick={() => handleEdit(record)}
        >
          Edit
        </Button>
      ),
    },
  ];

  return (
    <Modal
      title={
        <Space>
          <SettingOutlined />
          <span>Manage Organization Leave Types</span>
        </Space>
      }
      open={open}
      onCancel={() => {
        resetFormState();
        onClose();
      }}
      footer={null}
      width={800}
      destroyOnClose
    >
      <Card
        size="small"
        style={{ marginBottom: 16 }}
        title={
          <Space>
            {editingId ? <EditOutlined /> : <PlusOutlined />}
            <span>{editingId ? 'Edit Leave Type' : 'Create New Leave Type'}</span>
          </Space>
        }
        extra={
          editingId && (
            <Button size="small" onClick={resetFormState}>
              Cancel Edit
            </Button>
          )
        }
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => createOrUpdateMutation.mutate(values)}
          initialValues={{
            daysAllowed: 15,
            isPaid: true,
            requiresBalance: true,
          }}
        >
          <Row gutter={16}>
            <Col xs={24} sm={14}>
              <Form.Item
                name="name"
                label="Leave Type Name"
                rules={[
                  { required: true, message: 'Please enter a leave type name' },
                  { min: 3, message: 'Name must be at least 3 characters' },
                ]}
              >
                <Input placeholder="e.g. Parental Leave, Bereavement Leave" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={10}>
              <Form.Item
                name="daysAllowed"
                label="Annual Days Allowed"
                rules={[{ required: true, message: 'Please set days allowed' }]}
              >
                <InputNumber min={0} max={365} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item name="description" label="Description">
            <TextArea rows={2} placeholder="Brief policy description for employees..." />
          </Form.Item>

          <Row gutter={16} align="middle">
            <Col xs={12} sm={8}>
              <Form.Item
                name="isPaid"
                label="Paid Leave"
                valuePropName="checked"
              >
                <Switch checkedChildren="Paid" unCheckedChildren="Unpaid" />
              </Form.Item>
            </Col>
            <Col xs={12} sm={8}>
              <Form.Item
                name="requiresBalance"
                label="Deduct from Quota"
                valuePropName="checked"
              >
                <Switch checkedChildren="Yes" unCheckedChildren="No" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={8} style={{ textAlign: 'right' }}>
              <Button
                type="primary"
                htmlType="submit"
                loading={createOrUpdateMutation.isPending}
                icon={editingId ? <EditOutlined /> : <PlusOutlined />}
              >
                {editingId ? 'Save Changes' : 'Create Leave Type'}
              </Button>
            </Col>
          </Row>
        </Form>
      </Card>

      <Title level={5} style={{ margin: '16px 0 8px 0' }}>
        Current Leave Policies
      </Title>
      <Table
        columns={columns}
        dataSource={leaveTypes}
        rowKey="id"
        size="small"
        pagination={false}
      />
    </Modal>
  );
};
