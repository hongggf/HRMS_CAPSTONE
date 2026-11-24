import React, { useState, useMemo } from 'react';
import {
  Card,
  Tabs,
  Button,
  Table,
  Tag,
  Space,
  Row,
  Col,
  Statistic,
  Select,
  Typography,
  Popconfirm,
  Input,
  Progress,
  Steps,
  Alert,
  Modal,
  Descriptions,
  Divider,
  Empty,
  Rate,
  theme,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  RiseOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  EyeOutlined,
  SendOutlined,
  TrophyOutlined,
  AlertOutlined,
  BookOutlined,
  RocketOutlined,
  ReloadOutlined,
  CheckOutlined,
  UserOutlined,
  CalendarOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';

import { performanceApi } from '../../api/performance';
import {
  Goal,
  EmployeeGoalKPI,
  PerformanceReview,
  PerformanceRating,
  PromotionRequest,
  ImprovementPlan,
  EmployeePerformanceSummary,
} from '../../types/performance';
import { normalizeApiError } from '../../api/client';

const { Title, Text, Paragraph } = Typography;
const { TextArea } = Input;

export const EmployeePerformancePage: React.FC = () => {
  const queryClient = useQueryClient();
  const { token } = theme.useToken();

  const [activeTab, setActiveTab] = useState<string>('overview');
  const [selectedCycleId, setSelectedCycleId] = useState<number | 'ALL'>('ALL');
  const [selfAssessmentText, setSelfAssessmentText] = useState<string>('');
  const [selectedReviewModal, setSelectedReviewModal] = useState<PerformanceReview | null>(null);

  // 1. Fetch unified employee performance summary
  const {
    data: perfSummary,
    isLoading,
    refetch,
    isFetching,
  } = useQuery<EmployeePerformanceSummary>({
    queryKey: ['my-performance'],
    queryFn: () => performanceApi.getMyPerformance(),
    staleTime: 30000,
  });

  const currentCycle = perfSummary?.currentCycle;
  const currentReview = perfSummary?.currentReview;
  const isFinalized = currentReview?.status === 'FINALIZED';
  const isAcknowledged = Boolean(currentReview?.acknowledgedAt);

  // Synchronize initial self-assessment text when data loads
  React.useEffect(() => {
    if (currentReview?.employeeFeedback) {
      setSelfAssessmentText(currentReview.employeeFeedback);
    }
  }, [currentReview?.employeeFeedback]);

  // 2. Self-Assessment Mutation
  const selfAssessmentMutation = useMutation({
    mutationFn: (feedback: string) =>
      performanceApi.submitSelfAssessment({
        cycleId: currentCycle?.id,
        reviewId: currentReview?.id,
        employeeFeedback: feedback,
      }),
    onSuccess: () => {
      message.success('Self-assessment successfully submitted!');
      queryClient.invalidateQueries({ queryKey: ['my-performance'] });
    },
    onError: (err) => {
      message.error(normalizeApiError(err).message);
    },
  });

  // 3. Review Acknowledgment Mutation
  const acknowledgeMutation = useMutation({
    mutationFn: (reviewId: number) => performanceApi.acknowledgeReview(reviewId),
    onSuccess: () => {
      message.success('Performance review acknowledged successfully!');
      queryClient.invalidateQueries({ queryKey: ['my-performance'] });
    },
    onError: (err) => {
      message.error(normalizeApiError(err).message);
    },
  });

  // Helper for workflow steps
  const currentStep = useMemo(() => {
    if (!currentReview) return 0;
    switch (currentReview.status) {
      case 'DRAFT':
        return currentReview.employeeFeedback ? 1 : 0;
      case 'SUBMITTED':
      case 'UNDER_REVIEW':
        return 1;
      case 'HEAD_OF_HR_REVIEW':
        return 2;
      case 'FINALIZED':
        return 3;
      default:
        return 0;
    }
  }, [currentReview]);

  // Filtered goals
  const filteredGoals = useMemo(() => {
    const goals = perfSummary?.goals || [];
    if (selectedCycleId === 'ALL') return goals;
    return goals.filter((g) => g.cycleId === selectedCycleId);
  }, [perfSummary?.goals, selectedCycleId]);

  // Goal Table Columns
  const goalColumns: ColumnsType<Goal> = [
    {
      title: 'Goal Title & Description',
      key: 'title',
      render: (_, record) => (
        <Space orientation="vertical" size={2}>
          <Text strong>{record.title}</Text>
          {record.description && (
            <Text type="secondary" style={{ fontSize: 13 }}>
              {record.description}
            </Text>
          )}
          {record.measurement && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              Measurement: {record.measurement}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: 'Weight',
      dataIndex: 'weight',
      key: 'weight',
      width: 90,
      render: (w: number) => <Tag color="blue">{w}%</Tag>,
    },
    {
      title: 'Target Due Date',
      dataIndex: 'dueDate',
      key: 'dueDate',
      width: 130,
      render: (d: string) => dayjs(d).format('YYYY-MM-DD'),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 120,
      render: (status: string) => {
        const colorMap: Record<string, string> = {
          DRAFT: 'default',
          IN_PROGRESS: 'processing',
          COMPLETED: 'success',
          CANCELLED: 'error',
        };
        return <Tag color={colorMap[status] || 'default'}>{status}</Tag>;
      },
    },
    {
      title: 'KPIs Assigned',
      key: 'kpis',
      width: 120,
      render: (_, record) => (
        <Tag color="cyan">{(record.kpis || []).length} KPI(s)</Tag>
      ),
    },
  ];

  // History Review Columns
  const historyColumns: ColumnsType<PerformanceReview> = [
    {
      title: 'Performance Cycle',
      key: 'cycle',
      render: (_, record) => (
        <Space orientation="vertical" size={2}>
          <Text strong>{record.cycle?.name || `Cycle #${record.cycleId}`}</Text>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {record.cycle?.startDate ? dayjs(record.cycle.startDate).format('MMM YYYY') : ''} -{' '}
            {record.cycle?.endDate ? dayjs(record.cycle.endDate).format('MMM YYYY') : ''}
          </Text>
        </Space>
      ),
    },
    {
      title: 'Reviewer / Manager',
      key: 'reviewer',
      render: (_, record) => (
        <span>
          {record.reviewer
            ? `${record.reviewer.firstName} ${record.reviewer.lastName}`
            : 'Manager Evaluation'}
        </span>
      ),
    },
    {
      title: 'Final Rating',
      dataIndex: 'overallScore',
      key: 'overallScore',
      render: (score: number | null) =>
        score !== null && score !== undefined ? (
          <Space>
            <Rate allowHalf disabled defaultValue={score} count={5} style={{ fontSize: 14 }} />
            <Tag color="gold" style={{ fontWeight: 600 }}>
              {score.toFixed(1)} / 5.0
            </Tag>
          </Space>
        ) : (
          <Text type="secondary">N/A</Text>
        ),
    },
    {
      title: 'Completed Date',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      render: (d: string) => dayjs(d).format('YYYY-MM-DD'),
    },
    {
      title: 'Acknowledgment',
      key: 'ack',
      render: (_, record) =>
        record.acknowledgedAt ? (
          <Tag icon={<CheckCircleOutlined />} color="success">
            {dayjs(record.acknowledgedAt).format('YYYY-MM-DD')}
          </Tag>
        ) : (
          <Tag color="warning">Pending Acknowledgment</Tag>
        ),
    },
    {
      title: 'Action',
      key: 'action',
      render: (_, record) => (
        <Button
          size="small"
          icon={<EyeOutlined />}
          onClick={() => setSelectedReviewModal(record)}
        >
          View Review
        </Button>
      ),
    },
  ];

  return (
    <div style={{ padding: 24, minHeight: '100%', background: token.colorBgContainer }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 20,
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <Title level={3} style={{ margin: 0 }}>
            <RiseOutlined style={{ marginRight: 8, color: token.colorPrimary }} />
            My Performance
          </Title>
          <Text type="secondary">
            Continuous performance development, goals, self-assessments, and review history
          </Text>
        </div>
        <Space>
          <Button
            icon={<ReloadOutlined spin={isFetching} />}
            onClick={() => refetch()}
            disabled={isLoading}
          >
            Refresh
          </Button>
        </Space>
      </div>

      {/* Hero Card: Current Performance Cycle */}
      <Card
        style={{ marginBottom: 20, borderRadius: 8 }}
        title={
          <Space>
            <TrophyOutlined style={{ color: token.colorPrimary }} />
            <span>Current Performance Cycle</span>
            {currentCycle && (
              <Tag color={currentCycle.status === 'OPEN' ? 'green' : 'blue'}>
                {currentCycle.status}
              </Tag>
            )}
          </Space>
        }
      >
        {currentCycle ? (
          <Row gutter={[24, 16]} align="middle">
            <Col xs={24} md={8}>
              <Title level={4} style={{ margin: 0 }}>
                {currentCycle.name}
              </Title>
              {currentCycle.description && (
                <Paragraph type="secondary" style={{ marginTop: 4, marginBottom: 0 }}>
                  {currentCycle.description}
                </Paragraph>
              )}
              <div style={{ marginTop: 8 }}>
                <CalendarOutlined style={{ marginRight: 6, color: token.colorTextSecondary }} />
                <Text type="secondary">
                  {dayjs(currentCycle.startDate).format('MMM D, YYYY')} -{' '}
                  {dayjs(currentCycle.endDate).format('MMM D, YYYY')}
                </Text>
              </div>
            </Col>
            <Col xs={24} md={8}>
              <Statistic
                title="Active Goals"
                value={(perfSummary?.goals || []).length}
                prefix={<TrophyOutlined />}
              />
            </Col>
            <Col xs={24} md={8}>
              {isFinalized ? (
                <div>
                  <Statistic
                    title="Overall Performance Score"
                    value={currentReview?.overallScore ? currentReview.overallScore.toFixed(1) : 'N/A'}
                    suffix="/ 5.0"
                    styles={{ content: { color: token.colorSuccess } }}
                  />
                  {isAcknowledged ? (
                    <Tag icon={<CheckCircleOutlined />} color="success" style={{ marginTop: 6 }}>
                      Acknowledged on {dayjs(currentReview?.acknowledgedAt).format('YYYY-MM-DD')}
                    </Tag>
                  ) : (
                    <Popconfirm
                      title="Acknowledge Performance Review"
                      description="I acknowledge that I have received and reviewed my finalized performance evaluation."
                      onConfirm={() => currentReview && acknowledgeMutation.mutate(currentReview.id)}
                      okText="Yes, Acknowledge"
                      cancelText="Cancel"
                    >
                      <Button
                        type="primary"
                        size="small"
                        icon={<CheckOutlined />}
                        loading={acknowledgeMutation.isPending}
                        style={{ marginTop: 6 }}
                      >
                        Acknowledge Review
                      </Button>
                    </Popconfirm>
                  )}
                </div>
              ) : (
                <div>
                  <Text strong>Evaluation Status</Text>
                  <div style={{ marginTop: 4 }}>
                    <Tag color="orange" icon={<ClockCircleOutlined />}>
                      {currentReview?.status ? currentReview.status.replace(/_/g, ' ') : 'IN PROGRESS'}
                    </Tag>
                  </div>
                  <Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
                    Final ratings become visible once approved by HR.
                  </Text>
                </div>
              )}
            </Col>
          </Row>
        ) : (
          <Empty description="No active performance cycle found at this time." />
        )}

        {/* Workflow Progress Steps */}
        {currentCycle && (
          <div style={{ marginTop: 24, paddingTop: 16, borderTop: `1px solid ${token.colorBorderSecondary}` }}>
            <Text strong style={{ display: 'block', marginBottom: 12 }}>
              Review Workflow Progression
            </Text>
            <Steps
              size="small"
              current={currentStep}
              items={[
                {
                  title: 'Self-Assessment',
                  description: currentReview?.employeeFeedback ? 'Submitted' : 'Pending Submission',
                },
                {
                  title: 'Manager Evaluation',
                  description: currentStep >= 2 ? 'Completed' : 'In Review',
                },
                {
                  title: 'HR Final Review',
                  description: currentStep >= 3 ? 'Approved' : 'Pending HR Approval',
                },
                {
                  title: 'Review Finalized',
                  description: isAcknowledged ? 'Acknowledged' : isFinalized ? 'Ready for Acknowledgment' : 'Scheduled',
                },
              ]}
            />
          </div>
        )}
      </Card>

      {/* Main Tabs */}
      <Tabs
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'overview',
            label: (
              <span>
                <UserOutlined />
                Current Review & Assessment
              </span>
            ),
            children: (
              <Row gutter={[20, 20]}>
                {/* Left Column: Self-Assessment */}
                <Col xs={24} lg={12}>
                  <Card
                    title="Employee Self-Assessment"
                    extra={
                      currentReview?.employeeFeedback ? (
                        <Tag color="green">Submitted</Tag>
                      ) : (
                        <Tag color="orange">Pending</Tag>
                      )
                    }
                  >
                    <Paragraph type="secondary">
                      Reflect on your key accomplishments, challenges overcome, and progress against
                      your assigned goals during this cycle.
                    </Paragraph>
                    <TextArea
                      rows={6}
                      value={selfAssessmentText}
                      onChange={(e) => setSelfAssessmentText(e.target.value)}
                      placeholder="Summarize your key achievements, learning highlights, and goal contributions..."
                      disabled={isFinalized || selfAssessmentMutation.isPending}
                    />
                    <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text type="secondary" style={{ fontSize: 12 }}>
                        {isFinalized
                          ? 'Review is finalized. Self-assessment is locked.'
                          : 'You can update your self-assessment until manager evaluation concludes.'}
                      </Text>
                      {!isFinalized && (
                        <Button
                          type="primary"
                          icon={<SendOutlined />}
                          loading={selfAssessmentMutation.isPending}
                          disabled={!selfAssessmentText.trim()}
                          onClick={() => selfAssessmentMutation.mutate(selfAssessmentText.trim())}
                        >
                          Submit Self-Assessment
                        </Button>
                      )}
                    </div>
                  </Card>
                </Col>

                {/* Right Column: Manager Evaluation & Feedback */}
                <Col xs={24} lg={12}>
                  <Card
                    title="Manager Evaluation & Feedback"
                    extra={
                      isFinalized ? (
                        <Tag color="success">Official Finalized</Tag>
                      ) : (
                        <Tag color="default">Under Review</Tag>
                      )
                    }
                  >
                    {isFinalized ? (
                      <div>
                        <div style={{ marginBottom: 16 }}>
                          <Text strong>Overall Rating:</Text>
                          <div style={{ marginTop: 4 }}>
                            <Rate
                              allowHalf
                              disabled
                              defaultValue={currentReview?.overallScore || 0}
                              style={{ marginRight: 8 }}
                            />
                            <Tag color="gold" style={{ fontSize: 14 }}>
                              {currentReview?.overallScore?.toFixed(1)} / 5.0
                            </Tag>
                          </div>
                        </div>
                        <Divider style={{ margin: '12px 0' }} />
                        <div>
                          <Text strong>Manager Feedback:</Text>
                          <Paragraph style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>
                            {currentReview?.managerFeedback || 'No written manager comments provided.'}
                          </Paragraph>
                        </div>
                        {currentReview?.ratings && currentReview.ratings.length > 0 && (
                          <>
                            <Divider style={{ margin: '12px 0' }} />
                            <Text strong>Goal Scoring Breakdown:</Text>
                            <div style={{ marginTop: 8 }}>
                              {currentReview.ratings.map((r: PerformanceRating) => (
                                <div
                                  key={r.id}
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    padding: '6px 0',
                                    borderBottom: `1px dashed ${token.colorBorderSecondary}`,
                                  }}
                                >
                                  <Text>{r.goal?.title || `Goal #${r.goalId}`}</Text>
                                  <Tag color="blue">{r.rating} / 5.0</Tag>
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    ) : (
                      <Alert
                        message="Manager Evaluation in Progress"
                        description="Manager scores and narrative evaluations are strictly confidential during the review cycle. They will become accessible here as soon as HR finalizes and approves your review."
                        type="info"
                        showIcon
                        icon={<ClockCircleOutlined />}
                      />
                    )}
                  </Card>
                </Col>
              </Row>
            ),
          },
          {
            key: 'goals',
            label: (
              <span>
                <TrophyOutlined />
                My Goals & KPIs
              </span>
            ),
            children: (
              <Card>
                <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Space>
                    <Text strong>Filter by Cycle:</Text>
                    <Select
                      style={{ width: 220 }}
                      value={selectedCycleId}
                      onChange={(val) => setSelectedCycleId(val)}
                      options={[
                        { label: 'All Performance Cycles', value: 'ALL' },
                        ...(perfSummary?.allCycles || []).map((c) => ({
                          label: `${c.name} (${c.status})`,
                          value: c.id,
                        })),
                      ]}
                    />
                  </Space>
                  <Tag color="blue">
                    Total Goals: {filteredGoals.length}
                  </Tag>
                </div>

                <Table
                  dataSource={filteredGoals}
                  columns={goalColumns}
                  rowKey="id"
                  pagination={{ pageSize: 5 }}
                  expandable={{
                    expandedRowRender: (record) => {
                      const kpis: EmployeeGoalKPI[] = record.kpis || [];
                      if (kpis.length === 0) {
                        return <Text type="secondary">No specific KPIs attached to this goal.</Text>;
                      }
                      return (
                        <div style={{ margin: '8px 0 8px 24px' }}>
                          <Text strong style={{ fontSize: 13, marginBottom: 8, display: 'block' }}>
                            Associated Key Performance Indicators (KPIs)
                          </Text>
                          <Table
                            dataSource={kpis}
                            rowKey="id"
                            pagination={false}
                            size="small"
                            columns={[
                              {
                                title: 'KPI Name',
                                dataIndex: ['kpi', 'name'],
                                key: 'name',
                              },
                              {
                                title: 'Metric Measurement',
                                dataIndex: ['kpi', 'metric'],
                                key: 'metric',
                                render: (m) => m || '-',
                              },
                              {
                                title: 'Target',
                                dataIndex: 'targetValue',
                                key: 'target',
                                render: (v) => (v !== null ? v : '-'),
                              },
                              {
                                title: 'Actual Achievement',
                                dataIndex: 'actualValue',
                                key: 'actual',
                                render: (v) => (v !== null ? v : '-'),
                              },
                              {
                                title: 'Progress',
                                key: 'progress',
                                width: 160,
                                render: (_, row) => {
                                  const target = row.targetValue || 100;
                                  const actual = row.actualValue || 0;
                                  const percent = Math.min(100, Math.round((actual / target) * 100));
                                  return <Progress percent={percent} size="small" />;
                                },
                              },
                            ]}
                          />
                        </div>
                      );
                    },
                  }}
                />
              </Card>
            ),
          },
          {
            key: 'history',
            label: (
              <span>
                <ClockCircleOutlined />
                Completed Reviews & History
              </span>
            ),
            children: (
              <Card title="Past Performance Evaluations">
                <Table
                  dataSource={perfSummary?.completedReviews || []}
                  columns={historyColumns}
                  rowKey="id"
                  pagination={{ pageSize: 5 }}
                  locale={{
                    emptyText: 'No completed reviews found in your history yet.',
                  }}
                />
              </Card>
            ),
          },
          {
            key: 'development',
            label: (
              <span>
                <RocketOutlined />
                Development & Career
              </span>
            ),
            children: (
              <Row gutter={[20, 20]}>
                {/* Verified Skills */}
                <Col xs={24} md={12}>
                  <Card
                    title={
                      <Space>
                        <BookOutlined style={{ color: token.colorPrimary }} />
                        <span>Development Plan: Verified Skills</span>
                      </Space>
                    }
                  >
                    {perfSummary?.developmentPlan?.skills && perfSummary.developmentPlan.skills.length > 0 ? (
                      <Space wrap size={[8, 12]}>
                        {perfSummary.developmentPlan.skills.map((s) => {
                          const levelColors: Record<string, string> = {
                            BEGINNER: 'default',
                            INTERMEDIATE: 'blue',
                            ADVANCED: 'purple',
                            EXPERT: 'gold',
                          };
                          return (
                            <Tag
                              key={s.id}
                              color={levelColors[s.level] || 'blue'}
                              style={{ padding: '4px 10px', fontSize: 13 }}
                            >
                              {s.skillName} • {s.level}
                            </Tag>
                          );
                        })}
                      </Space>
                    ) : (
                      <Empty description="No skills registered yet." />
                    )}
                  </Card>
                </Col>

                {/* Assigned Professional Courses */}
                <Col xs={24} md={12}>
                  <Card
                    title={
                      <Space>
                        <BookOutlined style={{ color: token.colorPrimary }} />
                        <span>Active Learning & Growth Courses</span>
                      </Space>
                    }
                  >
                    {perfSummary?.developmentPlan?.trainings && perfSummary.developmentPlan.trainings.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {perfSummary.developmentPlan.trainings.map((t: any) => (
                          <div
                            key={t.id}
                            style={{
                              padding: 10,
                              borderRadius: 6,
                              background: token.colorFillAlter,
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <div>
                              <Text strong>{t.training?.title || 'Training'}</Text>
                              <div style={{ fontSize: 12, color: token.colorTextSecondary }}>
                                Category: {t.training?.category?.name || 'General'}
                              </div>
                            </div>
                            <Tag color={t.status === 'COMPLETED' ? 'green' : 'blue'}>
                              {t.status || 'ENROLLED'}
                            </Tag>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Empty description="No active trainings assigned." />
                    )}
                  </Card>
                </Col>

                {/* Approved Promotions (Strictly Official Only) */}
                <Col xs={24} md={12}>
                  <Card
                    title={
                      <Space>
                        <RocketOutlined style={{ color: token.colorSuccess }} />
                        <span>Official Promotion Milestones</span>
                      </Space>
                    }
                  >
                    {perfSummary?.promotions && perfSummary.promotions.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {perfSummary.promotions.map((p: PromotionRequest) => (
                          <div
                            key={p.id}
                            style={{
                              padding: 12,
                              borderRadius: 6,
                              border: `1px solid ${token.colorBorderSecondary}`,
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                              <Text strong style={{ fontSize: 14 }}>
                                {p.proposedPosition?.title || 'New Position'}
                              </Text>
                              <Tag color="success">APPROVED</Tag>
                            </div>
                            <div style={{ marginTop: 4, fontSize: 13, color: token.colorTextSecondary }}>
                              Previous: {p.currentPosition?.title || 'Prior Role'}
                            </div>
                            <div style={{ marginTop: 4, fontSize: 12, color: token.colorTextSecondary }}>
                              Effective Date: {dayjs(p.effectiveDate).format('MMMM D, YYYY')}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Text type="secondary">No official promotions recorded yet.</Text>
                    )}
                  </Card>
                </Col>

                {/* Performance Improvement Plan (PIP) if active/completed */}
                <Col xs={24} md={12}>
                  <Card
                    title={
                      <Space>
                        <AlertOutlined style={{ color: token.colorWarning }} />
                        <span>Performance Improvement Plan (PIP)</span>
                      </Space>
                    }
                  >
                    {perfSummary?.pips && perfSummary.pips.length > 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {perfSummary.pips.map((pip: ImprovementPlan) => (
                          <div
                            key={pip.id}
                            style={{
                              padding: 12,
                              borderRadius: 6,
                              border: `1px solid ${token.colorWarningBorder}`,
                              background: token.colorWarningBg,
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                              <Text strong>{pip.objective}</Text>
                              <Tag color={pip.status === 'COMPLETED' ? 'green' : 'orange'}>
                                {pip.status}
                              </Tag>
                            </div>
                            {pip.reason && (
                              <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 4 }}>
                                Reason: {pip.reason}
                              </Text>
                            )}
                            <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                              Timeline: {dayjs(pip.startDate).format('YYYY-MM-DD')} to {dayjs(pip.endDate).format('YYYY-MM-DD')}
                            </Text>
                            {pip.items && pip.items.length > 0 && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                {pip.items.map((item) => (
                                  <div key={item.id} style={{ fontSize: 12 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                      <span>{item.action}</span>
                                      <Text type="secondary">Due: {dayjs(item.dueDate).format('YYYY-MM-DD')}</Text>
                                    </div>
                                    <Progress percent={item.progress} size="small" />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <Text type="secondary">No active improvement plans on file.</Text>
                    )}
                  </Card>
                </Col>
              </Row>
            ),
          },
        ]}
      />

      {/* Review Details Modal */}
      <Modal
        title="Historical Performance Review"
        open={Boolean(selectedReviewModal)}
        onCancel={() => setSelectedReviewModal(null)}
        footer={[
          <Button key="close" onClick={() => setSelectedReviewModal(null)}>
            Close
          </Button>,
        ]}
        width={650}
      >
        {selectedReviewModal && (
          <Descriptions bordered column={1} size="small">
            <Descriptions.Item label="Performance Cycle">
              {selectedReviewModal.cycle?.name || `Cycle #${selectedReviewModal.cycleId}`}
            </Descriptions.Item>
            <Descriptions.Item label="Reviewer / Manager">
              {selectedReviewModal.reviewer
                ? `${selectedReviewModal.reviewer.firstName} ${selectedReviewModal.reviewer.lastName}`
                : 'Manager Reviewer'}
            </Descriptions.Item>
            <Descriptions.Item label="Overall Score">
              <Space>
                <Rate allowHalf disabled defaultValue={selectedReviewModal.overallScore || 0} />
                <Tag color="gold">{selectedReviewModal.overallScore?.toFixed(1)} / 5.0</Tag>
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="Manager Feedback">
              {selectedReviewModal.managerFeedback || 'None provided.'}
            </Descriptions.Item>
            <Descriptions.Item label="Employee Self-Assessment">
              {selectedReviewModal.employeeFeedback || 'None provided.'}
            </Descriptions.Item>
            <Descriptions.Item label="Acknowledgment Status">
              {selectedReviewModal.acknowledgedAt ? (
                <Tag color="success">
                  Acknowledged on {dayjs(selectedReviewModal.acknowledgedAt).format('YYYY-MM-DD HH:mm')}
                </Tag>
              ) : (
                <Tag color="warning">Not acknowledged</Tag>
              )}
            </Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </div>
  );
};
