import React, { useState } from 'react';
import {
  Card,
  Row,
  Col,
  Descriptions,
  Tag,
  Avatar,
  Typography,
  Button,
  Table,
  Modal,
  Form,
  Input,
  Select,
  Upload,
  Space,
  Alert,
  Empty,
  Spin,
  message,
  theme,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  UserOutlined,
  MailOutlined,
  PhoneOutlined,
  IdcardOutlined,
  ApartmentOutlined,
  UploadOutlined,
  FilePdfOutlined,
  FileTextOutlined,
  EditOutlined,
  SafetyCertificateOutlined,
  ReloadOutlined,
  LockOutlined,
  EyeOutlined,
  DownloadOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';

import { employeeApi } from '../../api/employee';
import { Employee, EmployeeDocument } from '../../types/employee';
import { normalizeApiError } from '../../api/client';
import {
  DocumentPreviewModal,
  useDocumentViewer,
} from '../../components/common/DocumentPreviewModal';

const { Title, Text } = Typography;

export const EmployeeProfilePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { token } = theme.useToken();
  const [editContactForm] = Form.useForm();
  const [uploadDocForm] = Form.useForm();

  const [isEditContactVisible, setIsEditContactVisible] = useState(false);
  const [isUploadDocVisible, setIsUploadDocVisible] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // 1. Fetch employee profile
  const {
    data: profile,
    isLoading,
    refetch,
    isFetching,
  } = useQuery<Employee>({
    queryKey: ['my-profile'],
    queryFn: employeeApi.getMyProfile,
  });

  const {
    loadingDocId,
    previewDoc,
    closePreview,
    viewDocument: handleViewDocument,
    downloadDocument: handleDownloadDocument,
  } = useDocumentViewer(profile?.id);

  // 2. Mutation to update non-sensitive contact information
  const updateContactMutation = useMutation({
    mutationFn: async (values: { phone?: string; gender?: string }) => {
      return employeeApi.updateMyProfile(values);
    },
    onSuccess: () => {
      message.success('Contact information updated successfully!');
      setIsEditContactVisible(false);
      queryClient.invalidateQueries({ queryKey: ['my-profile'] });
    },
    onError: (err: any) => {
      message.error(normalizeApiError(err).message || 'Failed to update contact info');
    },
  });

  // 3. Mutation to upload profile document
  const uploadDocMutation = useMutation({
    mutationFn: async (values: { documentType: string }) => {
      if (!profile) throw new Error('Profile not loaded');
      if (!selectedFile) throw new Error('Please select a file to upload');
      return employeeApi.uploadDocument(profile.id, selectedFile, values.documentType);
    },
    onSuccess: () => {
      message.success('Document uploaded successfully!');
      setIsUploadDocVisible(false);
      setSelectedFile(null);
      uploadDocForm.resetFields();
      queryClient.invalidateQueries({ queryKey: ['my-profile'] });
    },
    onError: (err: any) => {
      message.error(normalizeApiError(err).message || 'Failed to upload document');
    },
  });

  const getDocIcon = (type: string) => {
    switch (type) {
      case 'ID_CARD':
      case 'PASSPORT':
        return <IdcardOutlined style={{ color: token.colorPrimary, fontSize: 18 }} />;
      case 'CERTIFICATE':
        return <SafetyCertificateOutlined style={{ color: token.colorSuccess, fontSize: 18 }} />;
      case 'RESUME':
        return <FilePdfOutlined style={{ color: token.colorError, fontSize: 18 }} />;
      default:
        return <FileTextOutlined style={{ color: token.colorWarning, fontSize: 18 }} />;
    }
  };

  const documentColumns: ColumnsType<EmployeeDocument> = [
    {
      title: 'Document Type',
      dataIndex: 'documentType',
      key: 'documentType',
      render: (type: string) => (
        <Space direction="horizontal">
          {getDocIcon(type)}
          <Tag color="geekblue">{type}</Tag>
        </Space>
      ),
    },
    {
      title: 'File Name',
      dataIndex: 'fileName',
      key: 'fileName',
      render: (name: string, record: EmployeeDocument) => (
        <Button
          type="link"
          style={{ padding: 0, fontWeight: 500 }}
          onClick={() => handleViewDocument(record)}
          loading={loadingDocId === record.id}
        >
          {name || 'View Document'}
        </Button>
      ),
    },
    {
      title: 'Uploaded At',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (date: string, record: EmployeeDocument) =>
        dayjs(record.uploadedAt || date).format('MMM DD, YYYY hh:mm A'),
    },
    {
      title: 'Status',
      dataIndex: 'verificationStatus',
      key: 'verificationStatus',
      render: (status: string) =>
        status === 'VERIFIED' ? (
          <Tag color="success">Verified</Tag>
        ) : (
          <Tag color="default">{status || 'Pending Verification'}</Tag>
        ),
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: any, record: EmployeeDocument) => (
        <Space>
          <Button
            size="small"
            icon={<EyeOutlined />}
            loading={loadingDocId === record.id}
            onClick={() => handleViewDocument(record)}
          >
            View
          </Button>
          <Button
            size="small"
            icon={<DownloadOutlined />}
            loading={loadingDocId === record.id}
            onClick={() => handleDownloadDocument(record)}
          >
            Download
          </Button>
        </Space>
      ),
    },
  ];

  if (isLoading && !profile) {
    return (
      <div style={{ textAlign: 'center', padding: '100px 0' }}>
        <Spin size="large" />
        <div style={{ marginTop: 16 }}>
          <Text type="secondary">Loading your profile details...</Text>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div style={{ padding: 24, textAlign: 'center' }}>
        <Empty description="Employee profile could not be loaded." />
      </div>
    );
  }

  return (
    <div style={{ padding: 24, maxWidth: 1400, margin: '0 auto' }}>
      {/* Header Profile Banner */}
      <Card
        bordered={false}
        style={{
          marginBottom: 24,
          background: `linear-gradient(135deg, ${token.colorPrimaryBg} 0%, ${token.colorBgContainer} 100%)`,
        }}
      >
        <Row gutter={[24, 24]} align="middle">
          <Col xs={24} sm={6} md={4} style={{ textAlign: 'center' }}>
            <Avatar
              size={96}
              icon={<UserOutlined />}
              style={{
                backgroundColor: token.colorPrimary,
                fontSize: 40,
                boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
              }}
            >
              {profile.firstName?.[0]}
              {profile.lastName?.[0]}
            </Avatar>
          </Col>
          <Col xs={24} sm={18} md={14}>
            <Space direction="vertical" size={4}>
              <Space align="center" wrap>
                <Title level={3} style={{ margin: 0 }}>
                  {profile.firstName} {profile.lastName}
                </Title>
                <Tag color={profile.status === 'ACTIVE' ? 'success' : 'default'}>
                  {profile.status}
                </Tag>
                <Tag color="blue">{profile.employeeId}</Tag>
              </Space>

              <Text type="secondary" style={{ fontSize: 16 }}>
                {profile.position?.title || 'Team Member'} • {profile.department?.name || 'Department'}
              </Text>

              <Space wrap size={16} style={{ marginTop: 8 }}>
                <Space>
                  <MailOutlined style={{ color: token.colorPrimary }} />
                  <Text>{profile.email}</Text>
                </Space>
                {profile.phone && (
                  <Space>
                    <PhoneOutlined style={{ color: token.colorSuccess }} />
                    <Text>{profile.phone}</Text>
                  </Space>
                )}
              </Space>
            </Space>
          </Col>
          <Col xs={24} md={6} style={{ textAlign: 'right' }}>
            <Space wrap>
              <Button
                icon={<ReloadOutlined spin={isFetching} />}
                onClick={() => refetch()}
              >
                Refresh
              </Button>
              <Button
                type="primary"
                icon={<EditOutlined />}
                onClick={() => {
                  editContactForm.setFieldsValue({
                    phone: profile.phone,
                    gender: profile.gender,
                  });
                  setIsEditContactVisible(true);
                }}
              >
                Edit Contact
              </Button>
            </Space>
          </Col>
        </Row>
      </Card>

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        {/* Personal & Contact Information */}
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <UserOutlined style={{ color: token.colorPrimary }} />
                <span>Personal & Contact Information</span>
              </Space>
            }
            bordered={false}
            style={{ height: '100%' }}
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="Full Name">
                {profile.firstName} {profile.lastName}
              </Descriptions.Item>
              <Descriptions.Item label="Work Email">
                {profile.email}
              </Descriptions.Item>
              <Descriptions.Item label="Phone Number">
                {profile.phone || <Text type="secondary">Not provided</Text>}
              </Descriptions.Item>
              <Descriptions.Item label="Gender">
                {profile.gender || <Text type="secondary">Not specified</Text>}
              </Descriptions.Item>
              <Descriptions.Item label="Birth Date">
                {profile.dateOfBirth
                  ? dayjs(profile.dateOfBirth).format('MMMM DD, YYYY')
                  : <Text type="secondary">Not specified</Text>}
              </Descriptions.Item>
              <Descriptions.Item label="Employee ID">
                <Text code>{profile.employeeId}</Text>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>

        {/* Employment Information (Read-Only) */}
        <Col xs={24} lg={12}>
          <Card
            title={
              <Space>
                <ApartmentOutlined style={{ color: token.colorPrimary }} />
                <span>Employment Information</span>
                <Tag icon={<LockOutlined />} color="warning">
                  HR Admin Controlled
                </Tag>
              </Space>
            }
            bordered={false}
            style={{ height: '100%' }}
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="Employee ID">
                <Text strong>{profile.employeeId}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Department">
                {profile.department?.name || 'Unassigned'}
              </Descriptions.Item>
              <Descriptions.Item label="Position / Title">
                {profile.position?.title || 'Unassigned'}
              </Descriptions.Item>
              <Descriptions.Item label="Employment Status">
                <Tag color={profile.status === 'ACTIVE' ? 'success' : 'default'}>
                  {profile.status}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Hire Date">
                {profile.hireDate
                  ? dayjs(profile.hireDate).format('MMMM DD, YYYY')
                  : <Text type="secondary">Not recorded</Text>}
              </Descriptions.Item>
              <Descriptions.Item label="Employment Type">
                <Tag color="cyan">{profile.employmentType || 'FULL_TIME'}</Tag>
              </Descriptions.Item>
            </Descriptions>

            <Alert
              style={{ marginTop: 16 }}
              type="info"
              showIcon
              message="Security Notice"
              description="To modify organizational, department, or salary data, please contact your HR Administration department."
            />
          </Card>
        </Col>
      </Row>

      {/* My Documents Section */}
      <Card
        title={
          <Space>
            <IdcardOutlined style={{ color: token.colorPrimary }} />
            <span>My Documents</span>
          </Space>
        }
        extra={
          <Button
            type="primary"
            icon={<UploadOutlined />}
            onClick={() => {
              setSelectedFile(null);
              uploadDocForm.resetFields();
              setIsUploadDocVisible(true);
            }}
          >
            Upload Document
          </Button>
        }
        bordered={false}
      >
        <Table
          columns={documentColumns}
          dataSource={profile.documents || []}
          rowKey="id"
          pagination={{ pageSize: 5 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No profile documents uploaded yet. You can upload verification documents like ID card, passport, or certificates."
              />
            ),
          }}
        />
      </Card>

      {/* Edit Contact Modal */}
      <Modal
        title="Edit Contact Information"
        open={isEditContactVisible}
        onCancel={() => setIsEditContactVisible(false)}
        onOk={() => editContactForm.submit()}
        okText="Save Changes"
        confirmLoading={updateContactMutation.isPending}
      >
        <Form
          form={editContactForm}
          layout="vertical"
          onFinish={(values) => updateContactMutation.mutate(values)}
        >
          <Form.Item
            name="phone"
            label="Phone Number"
            rules={[{ required: true, message: 'Please enter your contact phone' }]}
          >
            <Input prefix={<PhoneOutlined />} placeholder="e.g. +1 555-0199" />
          </Form.Item>

          <Form.Item name="gender" label="Gender">
            <Select
              allowClear
              options={[
                { label: 'Male', value: 'MALE' },
                { label: 'Female', value: 'FEMALE' },
                { label: 'Other', value: 'OTHER' },
              ]}
              placeholder="Select gender"
            />
          </Form.Item>
        </Form>
      </Modal>

      {/* Upload Document Modal */}
      <Modal
        title="Upload Profile Document"
        open={isUploadDocVisible}
        onCancel={() => setIsUploadDocVisible(false)}
        onOk={() => uploadDocForm.submit()}
        okText="Upload"
        confirmLoading={uploadDocMutation.isPending}
      >
        <Form
          form={uploadDocForm}
          layout="vertical"
          onFinish={(values) => uploadDocMutation.mutate(values)}
          initialValues={{ documentType: 'ID_CARD' }}
        >
          <Form.Item
            name="documentType"
            label="Document Type"
            rules={[{ required: true, message: 'Please select document type' }]}
          >
            <Select
              options={[
                { label: 'ID Card / National ID', value: 'ID_CARD' },
                { label: 'Passport', value: 'PASSPORT' },
                { label: 'Resume / CV', value: 'RESUME' },
                { label: 'Certificate / Diploma', value: 'CERTIFICATE' },
                { label: 'Employment Contract', value: 'CONTRACT' },
                { label: 'Tax Document', value: 'TAX_DOCUMENT' },
                { label: 'Other Supporting Document', value: 'OTHER' },
              ]}
            />
          </Form.Item>

          <Form.Item
            label="Document File"
            required
            extra="Supported formats: PDF, PNG, JPG (Max 5MB)"
          >
            <Upload
              beforeUpload={(file) => {
                setSelectedFile(file);
                return false; // Prevent automatic upload
              }}
              maxCount={1}
              fileList={
                selectedFile
                  ? [
                      {
                        uid: '-1',
                        name: selectedFile.name,
                        status: 'done',
                      },
                    ]
                  : []
              }
              onRemove={() => setSelectedFile(null)}
            >
              <Button icon={<UploadOutlined />}>Select File</Button>
            </Upload>
          </Form.Item>
        </Form>
      </Modal>
      {/* Document Preview Modal */}
      <DocumentPreviewModal previewDoc={previewDoc} onClose={closePreview} />
    </div>
  );
};
