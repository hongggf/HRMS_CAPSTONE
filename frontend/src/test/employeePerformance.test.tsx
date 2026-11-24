import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EmployeePerformancePage } from '../pages/employee/EmployeePerformancePage';
import { performanceApi } from '../api/performance';
import { useAuthStore } from '../store/useAuthStore';
import { EmployeePerformanceSummary } from '../types/performance';

vi.mock('../api/performance', () => ({
  performanceApi: {
    getMyPerformance: vi.fn(),
    getMyGoals: vi.fn(),
    submitSelfAssessment: vi.fn(),
    acknowledgeReview: vi.fn(),
  },
}));

const mockSummaryUnfinalized: EmployeePerformanceSummary = {
  employee: {
    id: 101,
    employeeId: 'EMP-0101',
    firstName: 'Alice',
    lastName: 'Engineer',
    department: 'Engineering',
    position: 'Senior Engineer',
    manager: 'Bob Manager',
  },
  currentCycle: {
    id: 1,
    name: '2026 Annual Performance Cycle',
    description: 'Annual corporate review cycle',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    status: 'OPEN',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
  currentReview: {
    id: 501,
    cycleId: 1,
    employeeId: 101,
    status: 'DRAFT',
    overallScore: null,
    managerFeedback: null,
    employeeFeedback: 'Initial draft self assessment',
    acknowledgedAt: null,
    createdAt: '2026-06-01',
    updatedAt: '2026-06-01',
  },
  goals: [
    {
      id: 201,
      cycleId: 1,
      employeeId: 101,
      title: 'Deliver Core Microservices Architecture',
      description: 'Implement zero-downtime microservices',
      weight: 40,
      target: '100% complete',
      measurement: 'Production deployment sign-off',
      dueDate: '2026-11-30',
      status: 'IN_PROGRESS',
      createdAt: '2026-01-15',
      updatedAt: '2026-01-15',
      kpis: [
        {
          id: 301,
          goalId: 201,
          kpiId: 401,
          targetValue: 100,
          actualValue: 85,
          kpi: {
            id: 401,
            name: 'API Availability',
            metric: 'Uptime percentage',
            createdAt: '2026-01-01',
            updatedAt: '2026-01-01',
          },
        },
      ],
    },
  ],
  completedReviews: [],
  promotions: [
    {
      id: 601,
      employeeId: 101,
      currentPositionId: 10,
      proposedPositionId: 11,
      reason: 'Outstanding contribution',
      effectiveDate: '2026-07-01',
      status: 'APPROVED',
      requestedById: 2,
      createdAt: '2026-06-15',
      updatedAt: '2026-06-20',
      currentPosition: { id: 10, title: 'Engineer', code: 'ENG' },
      proposedPosition: { id: 11, title: 'Senior Engineer', code: 'SR_ENG' },
    },
  ],
  pips: [
    {
      id: 701,
      employeeId: 101,
      reason: 'Code review turnaround acceleration',
      objective: 'Reduce PR review lag to under 4 hours',
      startDate: '2026-03-01',
      endDate: '2026-06-01',
      status: 'ACTIVE',
      createdAt: '2026-03-01',
      updatedAt: '2026-03-01',
      items: [
        {
          id: 801,
          planId: 701,
          action: 'Review pending PRs each morning',
          target: '100% adherence',
          owner: 'Alice Engineer',
          dueDate: '2026-05-30',
          progress: 75,
          createdAt: '2026-03-01',
          updatedAt: '2026-03-01',
        },
      ],
    },
  ],
  developmentPlan: {
    skills: [
      { id: 901, skillName: 'Kubernetes', level: 'ADVANCED', acquiredAt: '2026-02-10' },
      { id: 902, skillName: 'TypeScript', level: 'EXPERT', acquiredAt: '2026-01-10' },
    ],
    trainings: [
      {
        id: 951,
        status: 'IN_PROGRESS',
        training: { id: 12, title: 'Cloud Native Systems', category: { name: 'DevOps' } },
      },
    ],
  },
  allCycles: [
    {
      id: 1,
      name: '2026 Annual Performance Cycle',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      status: 'OPEN',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
    },
  ],
};

const mockSummaryFinalized: EmployeePerformanceSummary = {
  ...mockSummaryUnfinalized,
  currentReview: {
    id: 501,
    cycleId: 1,
    employeeId: 101,
    status: 'FINALIZED',
    overallScore: 4.8,
    managerFeedback: 'Alice has exceeded all delivery expectations and exhibited remarkable mentoring.',
    employeeFeedback: 'Delivered all microservices ahead of Q4 freeze.',
    acknowledgedAt: null,
    createdAt: '2026-06-01',
    updatedAt: '2026-11-20',
    ratings: [
      {
        id: 551,
        reviewId: 501,
        goalId: 201,
        rating: 4.8,
        comment: 'Superb architecture execution',
        goal: mockSummaryUnfinalized.goals[0],
      },
    ],
  },
  completedReviews: [
    {
      id: 500,
      cycleId: 1,
      employeeId: 101,
      status: 'FINALIZED',
      overallScore: 4.5,
      managerFeedback: 'Strong overall annual delivery.',
      employeeFeedback: 'Successful year.',
      acknowledgedAt: '2026-01-15T10:00:00Z',
      createdAt: '2025-06-01',
      updatedAt: '2025-12-20',
      cycle: {
        id: 99,
        name: '2025 Annual Performance Cycle',
        startDate: '2025-01-01',
        endDate: '2025-12-31',
        status: 'CLOSED',
        createdAt: '2025-01-01',
        updatedAt: '2025-01-01',
      },
    },
  ],
};

describe('EmployeePerformancePage Frontend Tests', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    useAuthStore.getState().login(
      {
        id: 101,
        email: 'alice@company.com',
        roles: ['EMPLOYEE'],
      },
      'fake-token',
      'fake-refresh',
    );
    vi.clearAllMocks();
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Routes>
            <Route path="*" element={<EmployeePerformancePage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it('renders My Performance header, current cycle hero card, and review workflow steps', async () => {
    vi.mocked(performanceApi.getMyPerformance).mockResolvedValue(mockSummaryUnfinalized);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('My Performance')).toBeInTheDocument();
      expect(screen.getByText('2026 Annual Performance Cycle')).toBeInTheDocument();
      expect(screen.getByText('Review Workflow Progression')).toBeInTheDocument();
      expect(screen.getByText('Self-Assessment')).toBeInTheDocument();
      expect(screen.getByText('Manager Evaluation')).toBeInTheDocument();
    });
  });

  it('masks confidential manager evaluation when review is unfinalized and shows notice', async () => {
    vi.mocked(performanceApi.getMyPerformance).mockResolvedValue(mockSummaryUnfinalized);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Manager Evaluation in Progress')).toBeInTheDocument();
      expect(
        screen.getByText(/Manager scores and narrative evaluations are strictly confidential/),
      ).toBeInTheDocument();
    });
  });

  it('allows employee to submit self-assessment narrative', async () => {
    vi.mocked(performanceApi.getMyPerformance).mockResolvedValue(mockSummaryUnfinalized);
    vi.mocked(performanceApi.submitSelfAssessment).mockResolvedValue({ success: true });

    renderComponent();

    // Wait until initial data is loaded into display value
    await waitFor(() => {
      expect(screen.getByDisplayValue('Initial draft self assessment')).toBeInTheDocument();
    });

    const input = screen.getByDisplayValue('Initial draft self assessment');
    fireEvent.change(input, { target: { value: 'Successfully shipped real-time WebSocket notifications.' } });

    const submitBtn = screen.getByRole('button', { name: /Submit Self-Assessment/i });
    expect(submitBtn).toBeEnabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(performanceApi.submitSelfAssessment).toHaveBeenCalledWith({
        cycleId: 1,
        reviewId: 501,
        employeeFeedback: 'Successfully shipped real-time WebSocket notifications.',
      });
    });
  });

  it('displays finalized manager feedback, overall score, and allows review acknowledgment', async () => {
    vi.mocked(performanceApi.getMyPerformance).mockResolvedValue(mockSummaryFinalized);
    vi.mocked(performanceApi.acknowledgeReview).mockResolvedValue({ success: true });

    renderComponent();

    await waitFor(() => {
      expect(screen.getByText('Official Finalized')).toBeInTheDocument();
      expect(
        screen.getByText(/Alice has exceeded all delivery expectations and exhibited remarkable mentoring/),
      ).toBeInTheDocument();
      expect(screen.getByText('Acknowledge Review')).toBeInTheDocument();
    });

    // Click acknowledge button
    const ackBtn = screen.getByText('Acknowledge Review');
    fireEvent.click(ackBtn);

    // Confirm in popconfirm
    await waitFor(() => {
      expect(screen.getByText('Yes, Acknowledge')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('Yes, Acknowledge'));

    await waitFor(() => {
      expect(performanceApi.acknowledgeReview).toHaveBeenCalledWith(501);
    });
  });

  it('renders My Goals & KPIs tab with goal weights and target due date', async () => {
    vi.mocked(performanceApi.getMyPerformance).mockResolvedValue(mockSummaryUnfinalized);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /My Goals & KPIs/i })).toBeInTheDocument();
    });

    const goalsTab = screen.getByRole('tab', { name: /My Goals & KPIs/i });
    fireEvent.click(goalsTab);

    await waitFor(() => {
      expect(screen.getByText('Deliver Core Microservices Architecture')).toBeInTheDocument();
      expect(screen.getByText('40%')).toBeInTheDocument();
      expect(screen.getByText('1 KPI(s)')).toBeInTheDocument();
    });
  });

  it('renders Development & Career tab with verified skills and approved promotions', async () => {
    vi.mocked(performanceApi.getMyPerformance).mockResolvedValue(mockSummaryUnfinalized);

    renderComponent();

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /Development & Career/i })).toBeInTheDocument();
    });

    const devTab = screen.getByRole('tab', { name: /Development & Career/i });
    fireEvent.click(devTab);

    await waitFor(() => {
      expect(screen.getByText(/Kubernetes/i)).toBeInTheDocument();
      expect(screen.getByText(/TypeScript/i)).toBeInTheDocument();
      expect(screen.getByText('Cloud Native Systems')).toBeInTheDocument();
      expect(screen.getByText('Official Promotion Milestones')).toBeInTheDocument();
      expect(screen.getByText('Senior Engineer')).toBeInTheDocument();
      expect(screen.getByText(/Code review turnaround acceleration/i)).toBeInTheDocument();
    });
  });
});
