import React, { useState, useEffect } from 'react';
import { Modal, Form, Select, Input, Alert, message, Typography } from 'antd';
import { AuditOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { Employee } from '../../types/employee';
import { AttendanceRecord, AttendanceStatus } from '../../types/attendance';
import { attendanceApi } from '../../api/attendance';
import {
  DOCUMENTED_TIMEZONE,
  formatDateOnly,
  formatTimestamp,
} from '../../utils/dateUtils';
import { useAuthStore } from '../../store/useAuthStore';

const { Text } = Typography;

interface AttendanceCorrectionModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  employees: Employee[];
  selectedRecord?: AttendanceRecord | null;
}

export const AttendanceCorrectionModal: React.FC<
  AttendanceCorrectionModalProps
> = ({ open, onClose, onSuccess, employees, selectedRecord }) => {
  const [form] = Form.useForm();
  const { user } = useAuthStore();
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [backendError, setBackendError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setBackendError(null);
      const dateStr = selectedRecord?.date
        ? selectedRecord.date.split('T')[0]
        : new Date().toISOString().split('T')[0];

      form.setFieldsValue({
        employeeId:
          selectedRecord?.employeeId || (employees[0]?.id ?? undefined),
        date: dateStr,
        proposedCheckIn: selectedRecord?.checkIn || `${dateStr}T09:00:00.000Z`,
        proposedCheckOut: selectedRecord?.checkOut || `${dateStr}T17:00:00.000Z`,
        status: selectedRecord?.status,
        reason: '',
        actingHr: user?.email || 'HR Officer',
      });
    }
  }, [open, selectedRecord, employees, user, form]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      setBackendError(null);

      if (!selectedRecord) {
        message.warning('Please select an attendance record to edit.');
        return;
      }

      await attendanceApi.updateAttendance(selectedRecord.id, {
        checkIn: values.proposedCheckIn ? values.proposedCheckIn.trim() : null,
        checkOut: values.proposedCheckOut ? values.proposedCheckOut.trim() : null,
        status: values.status as AttendanceStatus | undefined,
        reason: values.reason.trim(),
      });

      message.success('Attendance record updated and logged in audit trail');
      onSuccess();
      onClose();
    } catch (err: any) {
      if (err.errorFields) return;
      const msg =
        err.response?.data?.error || err.message || 'Failed to update attendance';
      setBackendError(msg);
      message.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={
        <span>
          <AuditOutlined style={{ marginRight: 8, color: '#fa8c16' }} />
          Administrative Attendance Correction ({DOCUMENTED_TIMEZONE})
        </span>
      }
      open={open}
      onOk={handleSubmit}
      onCancel={onClose}
      confirmLoading={submitting}
      okText="Save Correction"
      okButtonProps={{ disabled: submitting }}
      destroyOnHidden
      width={580}
    >
      <Alert
        message="Direct HR Attendance Edit & Audit Trail"
        description="Updates recalculate working hours, late minutes, and early departure automatically while recording original and updated values in the audit log."
        type="warning"
        showIcon
        icon={<InfoCircleOutlined />}
        style={{ marginBottom: 16 }}
      />

      {backendError && (
        <Alert
          message="Correction Error"
          description={backendError}
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          closable
          onClose={() => setBackendError(null)}
        />
      )}

      {selectedRecord && (
        <div
          style={{
            background: '#fafafa',
            padding: 12,
            borderRadius: 6,
            marginBottom: 16,
            border: '1px solid #f0f0f0',
          }}
        >
          <Text strong style={{ display: 'block', marginBottom: 4 }}>
            Original Attendance Record:
          </Text>
          <div style={{ fontSize: 13, color: '#595959' }}>
            <div>
              <strong>Employee:</strong>{' '}
              {selectedRecord.employee
                ? `${selectedRecord.employee.firstName} ${selectedRecord.employee.lastName} (${selectedRecord.employee.employeeId})`
                : `ID: ${selectedRecord.employeeId}`}
            </div>
            <div>
              <strong>Date:</strong> {formatDateOnly(selectedRecord.date)}
            </div>
            <div>
              <strong>Original Check-In:</strong>{' '}
              {formatTimestamp(selectedRecord.checkIn)}
            </div>
            <div>
              <strong>Original Check-Out:</strong>{' '}
              {formatTimestamp(selectedRecord.checkOut)}
            </div>
          </div>
        </div>
      )}

      <Form form={form} layout="vertical">
        <Form.Item
          name="employeeId"
          label="Target Employee"
          rules={[{ required: true, message: 'Employee is required' }]}
        >
          <Select
            showSearch
            placeholder="Search employee..."
            optionFilterProp="children"
            disabled={!!selectedRecord || submitting}
          >
            {employees.map((emp) => (
              <Select.Option key={emp.id} value={emp.id}>
                {emp.employeeId} - {emp.firstName} {emp.lastName} (
                {emp.department?.name || 'No Dept'})
              </Select.Option>
            ))}
          </Select>
        </Form.Item>

        <Form.Item
          name="date"
          label="Attendance Date (UTC)"
          rules={[{ required: true, message: 'Date is required' }]}
        >
          <Input disabled={!!selectedRecord || submitting} />
        </Form.Item>

        <Form.Item
          name="proposedCheckIn"
          label="Proposed Check-In Timestamp (ISO UTC)"
          rules={[
            {
              required: true,
              message: 'Proposed check-in timestamp is required',
            },
          ]}
          extra="Server timestamp will be recorded in documented UTC timezone"
        >
          <Input placeholder="YYYY-MM-DDTHH:mm:ss.sssZ" disabled={submitting} />
        </Form.Item>

        <Form.Item
          name="proposedCheckOut"
          label="Proposed Check-Out Timestamp (ISO UTC)"
          rules={[
            {
              required: true,
              message: 'Proposed check-out timestamp is required',
            },
          ]}
          extra="Must be later than proposed check-in timestamp"
        >
          <Input placeholder="YYYY-MM-DDTHH:mm:ss.sssZ" disabled={submitting} />
        </Form.Item>

        <Form.Item name="status" label="Status Override (Optional)">
          <Select allowClear placeholder="Auto-calculate from shift" disabled={submitting}>
            <Select.Option value="PRESENT">PRESENT</Select.Option>
            <Select.Option value="LATE">LATE</Select.Option>
            <Select.Option value="EARLY_LEAVE">EARLY_LEAVE</Select.Option>
            <Select.Option value="ABSENT">ABSENT</Select.Option>
            <Select.Option value="LEAVE">LEAVE</Select.Option>
            <Select.Option value="HOLIDAY">HOLIDAY</Select.Option>
          </Select>
        </Form.Item>

        <Form.Item
          name="reason"
          label="Mandatory Correction Reason & Justification"
          rules={[
            {
              required: true,
              message: 'A justification reason is strictly required',
            },
            {
              min: 3,
              message: 'Please provide a brief reason (at least 3 characters)',
            },
          ]}
        >
          <Input.TextArea
            rows={3}
            placeholder="e.g. Employee forgot to clock out; confirmed end time with team lead."
            disabled={submitting}
          />
        </Form.Item>

        <Form.Item name="actingHr" label="Acting HR Reviewer">
          <Input disabled />
        </Form.Item>
      </Form>
    </Modal>
  );
};
