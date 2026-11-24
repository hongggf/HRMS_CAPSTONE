import React, { useState, useMemo } from 'react';
import {
  Card,
  Row,
  Col,
  List,
  Tag,
  Button,
  Typography,
  Space,
  Badge,
  Tabs,
  Empty,
  Spin,
  Statistic,
  message,
  theme,
} from 'antd';
import {
  BellOutlined,
  CheckCircleOutlined,
  InfoCircleOutlined,
  WarningOutlined,
  AlertOutlined,
  CheckOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

import { notificationApi } from '../../api/notification';
import { NotificationItem } from '../../types/api';
import { normalizeApiError } from '../../api/client';

dayjs.extend(relativeTime);

const { Title, Text, Paragraph } = Typography;

export const EmployeeNotificationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { token } = theme.useToken();
  const [filterType, setFilterType] = useState<string>('ALL');

  // 1. Fetch all notifications
  const {
    data: notifications = [],
    isLoading,
    refetch,
    isFetching,
  } = useQuery<NotificationItem[]>({
    queryKey: ['notifications'],
    queryFn: notificationApi.getNotifications,
  });

  // 2. Fetch unread count
  const { data: unreadCount = 0 } = useQuery<number>({
    queryKey: ['notifications-unread-count'],
    queryFn: notificationApi.getUnreadCount,
  });

  // 3. Mark single as read
  const markAsReadMutation = useMutation({
    mutationFn: (id: number) => notificationApi.markAsRead(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
    onError: (err: any) => {
      message.error(normalizeApiError(err).message || 'Failed to mark notification as read');
    },
  });

  // 4. Mark all as read
  const markAllMutation = useMutation({
    mutationFn: notificationApi.markAllAsRead,
    onSuccess: () => {
      message.success('All notifications marked as read.');
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
    onError: (err: any) => {
      message.error(normalizeApiError(err).message || 'Failed to mark all as read');
    },
  });

  // Filtered list
  const filteredNotifications = useMemo(() => {
    if (filterType === 'ALL') return notifications;
    if (filterType === 'UNREAD') return notifications.filter((n) => !n.isRead);
    return notifications.filter((n) => n.type === filterType);
  }, [notifications, filterType]);

  const renderTypeIcon = (type: string) => {
    switch (type) {
      case 'SUCCESS':
        return <CheckCircleOutlined style={{ color: token.colorSuccess, fontSize: 20 }} />;
      case 'WARNING':
        return <WarningOutlined style={{ color: token.colorWarning, fontSize: 20 }} />;
      case 'ALERT':
        return <AlertOutlined style={{ color: token.colorError, fontSize: 20 }} />;
      default:
        return <InfoCircleOutlined style={{ color: token.colorInfo, fontSize: 20 }} />;
    }
  };

  const renderTypeTag = (type: string) => {
    switch (type) {
      case 'SUCCESS':
        return <Tag color="success">SUCCESS</Tag>;
      case 'WARNING':
        return <Tag color="warning">WARNING</Tag>;
      case 'ALERT':
        return <Tag color="error">ALERT</Tag>;
      default:
        return <Tag color="blue">INFO</Tag>;
    }
  };

  if (isLoading && notifications.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '100px 0' }}>
        <Spin size="large" />
        <div style={{ marginTop: 16 }}>
          <Text type="secondary">Loading notifications...</Text>
        </div>
      </div>
    );
  }

  const readCount = notifications.filter((n) => n.isRead).length;

  return (
    <div style={{ padding: 24, maxWidth: 1200, margin: '0 auto' }}>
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
            Notifications
          </Title>
          <Text type="secondary">
            Stay updated with real HRMS event notifications, approvals, and alerts
          </Text>
        </div>
        <Space wrap>
          <Button
            icon={<ReloadOutlined spin={isFetching} />}
            onClick={() => refetch()}
          >
            Refresh
          </Button>
          <Button
            type="primary"
            icon={<CheckOutlined />}
            disabled={unreadCount === 0}
            loading={markAllMutation.isPending}
            onClick={() => markAllMutation.mutate()}
          >
            Mark All as Read
          </Button>
        </Space>
      </div>

      {/* Metrics Row */}
      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="Total Notifications"
              value={notifications.length}
              prefix={<BellOutlined style={{ color: token.colorPrimary }} />}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="Unread"
              value={unreadCount}
              prefix={<Badge status="processing" />}
              valueStyle={{ color: unreadCount > 0 ? token.colorError : undefined }}
            />
          </Card>
        </Col>
        <Col xs={24} sm={8}>
          <Card bordered={false}>
            <Statistic
              title="Read & Acknowledged"
              value={readCount}
              prefix={<CheckCircleOutlined style={{ color: token.colorSuccess }} />}
            />
          </Card>
        </Col>
      </Row>

      {/* Notifications Card */}
      <Card
        bordered={false}
        title={
          <Tabs
            activeKey={filterType}
            onChange={setFilterType}
            items={[
              { key: 'ALL', label: `All (${notifications.length})` },
              { key: 'UNREAD', label: `Unread (${unreadCount})` },
              { key: 'SUCCESS', label: 'Success' },
              { key: 'INFO', label: 'Info' },
              { key: 'WARNING', label: 'Warning' },
              { key: 'ALERT', label: 'Alert' },
            ]}
          />
        }
      >
        <List
          itemLayout="horizontal"
          dataSource={filteredNotifications}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No notifications found."
              />
            ),
          }}
          renderItem={(item) => (
            <List.Item
              style={{
                backgroundColor: item.isRead ? undefined : token.colorFillAlter,
                padding: '16px 20px',
                borderRadius: 8,
                marginBottom: 8,
                transition: 'background 0.3s ease',
              }}
              actions={[
                !item.isRead ? (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => markAsReadMutation.mutate(item.id)}
                    loading={
                      markAsReadMutation.isPending &&
                      markAsReadMutation.variables === item.id
                    }
                  >
                    Mark as Read
                  </Button>
                ) : (
                  <Tag color="default">Read</Tag>
                ),
              ]}
            >
              <List.Item.Meta
                avatar={
                  <div style={{ marginTop: 4 }}>
                    {renderTypeIcon(item.type)}
                  </div>
                }
                title={
                  <Space align="center" wrap>
                    <Text strong style={{ fontSize: 15 }}>
                      {item.title}
                    </Text>
                    {renderTypeTag(item.type)}
                    {item.entityType && (
                      <Tag color="geekblue">{item.entityType}</Tag>
                    )}
                    {!item.isRead && <Badge status="error" text="New" />}
                  </Space>
                }
                description={
                  <div style={{ marginTop: 4 }}>
                    <Paragraph style={{ margin: 0, color: token.colorText }}>
                      {item.message}
                    </Paragraph>
                    <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
                      {dayjs(item.createdAt).fromNow()} • {dayjs(item.createdAt).format('MMM DD, YYYY hh:mm A')}
                    </Text>
                  </div>
                }
              />
            </List.Item>
          )}
        />
      </Card>
    </div>
  );
};
