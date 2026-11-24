import React from 'react';
import {
  DashboardOutlined,
  ApartmentOutlined,
  SolutionOutlined,
  TeamOutlined,
  UserOutlined,
  ScheduleOutlined,
  DollarOutlined,
  RiseOutlined,
  ReadOutlined,
  SafetyCertificateOutlined,
  BankOutlined,
  ThunderboltOutlined,
  FolderOpenOutlined,
  AuditOutlined,
  ApiOutlined,
  CalendarOutlined,
  BellOutlined,
} from '@ant-design/icons';
import { RoleName } from '../types/api';

export interface NavigationItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  roles?: RoleName[];
  children?: NavigationItem[];
  isDev?: boolean;
  phase?: string;
  description?: string;
}

export const NAVIGATION_CONFIG: NavigationItem[] = [
  {
    key: '/dashboard',
    label: 'Dashboard',
    icon: <DashboardOutlined />,
    roles: [
      'HEAD_OF_HR',
      'HR_RECRUITMENT',
      'HR_ADMIN',
      'HR_ATTENDANCE',
      'HR_PAYROLL',
      'HR_PERFORMANCE',
      'HR_LND',
    ],
    description:
      'Role-aware operational metrics and pending approvals overview',
  },
  {
    key: '/tasks',
    label: 'Tasks & Approvals',
    icon: <AuditOutlined />,
    roles: [
      'HEAD_OF_HR',
      'HR_RECRUITMENT',
      'HR_ADMIN',
      'HR_ATTENDANCE',
      'HR_PAYROLL',
      'HR_PERFORMANCE',
      'HR_LND',
    ],
    description: 'Executive review desk and workflow status tracker',
  },
  {
    key: '/org-group',
    label: 'Organization & Workforce',
    icon: <BankOutlined />,
    roles: ['HEAD_OF_HR', 'HR_ADMIN', 'HR_RECRUITMENT'],
    children: [
      {
        key: '/organization',
        label: 'Departments & Structure',
        icon: <ApartmentOutlined />,
        roles: ['HEAD_OF_HR', 'HR_ADMIN'],
        description:
          'Manage departmental hierarchies, positions, and company nodes',
      },
      {
        key: '/workforce',
        label: 'Workforce Planning',
        icon: <SolutionOutlined />,
        roles: ['HEAD_OF_HR', 'HR_RECRUITMENT', 'HR_ADMIN'],
        description:
          'Forecast headcount requirements, budgets, and quota plans',
      },
    ],
  },
  {
    key: '/talent-group',
    label: 'Talent & Employees',
    icon: <TeamOutlined />,
    roles: ['HEAD_OF_HR', 'HR_RECRUITMENT', 'HR_ADMIN'],
    children: [
      {
        key: '/recruitment',
        label: 'Recruitment & ATS',
        icon: <FolderOpenOutlined />,
        roles: ['HEAD_OF_HR', 'HR_RECRUITMENT'],
        description:
          'Candidate pipelines, job requisitions, and interview stages',
      },
      {
        key: '/employees',
        label: 'Employee Directory',
        icon: <UserOutlined />,
        roles: ['HEAD_OF_HR', 'HR_ADMIN'],
        description:
          'Personnel records, status lifecycle, documents, and profiles',
      },
    ],
  },
  {
    key: '/operations-group',
    label: 'Operations & Payroll',
    icon: <ThunderboltOutlined />,
    roles: ['HEAD_OF_HR', 'HR_ATTENDANCE', 'HR_PAYROLL'],
    children: [
      {
        key: '/attendance',
        label: 'Attendance Management',
        icon: <ScheduleOutlined />,
        roles: ['HEAD_OF_HR', 'HR_ATTENDANCE'],
        isDev: false,
        phase: 'Phase 6',
        description:
          'Attendance review, exceptions, correction requests, shifts, leave reference & overtime audit',
      },
      {
        key: '/payroll',
        label: 'Payroll Processing',
        icon: <DollarOutlined />,
        roles: ['HEAD_OF_HR', 'HR_PAYROLL'],
        isDev: false,
        phase: 'Phase 7',
        description:
          'Salary calculations, period locks, allowances, and payslips',
      },
    ],
  },
  {
    key: '/growth-group',
    label: 'Growth & Governance',
    icon: <RiseOutlined />,
    roles: ['HEAD_OF_HR', 'HR_PERFORMANCE', 'HR_LND', 'HR_ADMIN'],
    children: [
      {
        key: '/performance',
        label: 'Performance & Reviews',
        icon: <RiseOutlined />,
        roles: ['HEAD_OF_HR', 'HR_PERFORMANCE'],
        isDev: false,
        phase: 'Phase 8',
        description:
          'Annual appraisals, KPI scoring, and performance improvement plans',
      },
      {
        key: '/lnd',
        label: 'Learning & Dev',
        icon: <ReadOutlined />,
        roles: ['HEAD_OF_HR', 'HR_LND'],
        isDev: false,
        phase: 'Phase 8',
        description:
          'Training programs, employee enrollments, and certification logs',
      },
      {
        key: '/users',
        label: 'User Administration',
        icon: <TeamOutlined />,
        roles: ['HEAD_OF_HR', 'HR_ADMIN'],
        isDev: false,
        phase: 'Phase 9',
        description:
          'Directory, account activation, role assignment and lockout governance',
      },
      {
        key: '/audit-logs',
        label: 'Audit & Compliance',
        icon: <SafetyCertificateOutlined />,
        roles: ['HEAD_OF_HR', 'HR_ADMIN'],
        isDev: false,
        phase: 'Phase 9',
        description:
          'Immutable system audit trails, security event history, and change logs',
      },
      {
        key: '/data-logs',
        label: 'System Data Logs',
        icon: <ApiOutlined />,
        roles: ['HEAD_OF_HR', 'HR_ADMIN'],
        isDev: false,
        phase: 'Network DevTools',
        description:
          'Real-time API network inspector, payload verification, and returned response data',
      },
    ],
  },
];

export const EMPLOYEE_NAVIGATION_CONFIG: NavigationItem[] = [
  {
    key: '/employee/dashboard',
    label: 'Dashboard',
    icon: <DashboardOutlined />,
    roles: ['EMPLOYEE', 'HEAD_OF_HR'],
    description: 'Personalized employee self-service overview',
  },
  {
    key: '/employee/attendance',
    label: 'My Attendance',
    icon: <ScheduleOutlined />,
    roles: ['EMPLOYEE', 'HEAD_OF_HR'],
    description: 'Clock in/out, view shifts, hours, and attendance logs',
  },
  {
    key: '/employee/leave',
    label: 'My Leave',
    icon: <CalendarOutlined />,
    roles: ['EMPLOYEE', 'HEAD_OF_HR'],
    description: 'Leave balances, requests, and approval status tracker',
  },
  {
    key: '/employee/payslips',
    label: 'My Payslips',
    icon: <DollarOutlined />,
    roles: ['EMPLOYEE', 'HEAD_OF_HR'],
    description: 'Official monthly payslips and compensation records',
  },
  {
    key: '/employee/learning',
    label: 'My Learning',
    icon: <ReadOutlined />,
    roles: ['EMPLOYEE', 'HEAD_OF_HR'],
    description: 'Professional development courses, schedules, and skills',
  },
  {
    key: '/employee/performance',
    label: 'My Performance',
    icon: <RiseOutlined />,
    roles: ['EMPLOYEE', 'HEAD_OF_HR'],
    description: 'Current cycle, goals & KPIs, self-assessments, and review history',
  },
  {
    key: '/employee/profile',
    label: 'My Profile',
    icon: <UserOutlined />,
    roles: ['EMPLOYEE', 'HEAD_OF_HR'],
    description: 'Employment records, contact information, and documents',
  },
  {
    key: '/employee/notifications',
    label: 'Notifications',
    icon: <BellOutlined />,
    roles: ['EMPLOYEE', 'HEAD_OF_HR'],
    description: 'HRMS notifications, status updates, and alerts',
  },
];

/**
 * Filters hierarchical navigation configuration based on active user roles.
 * A parent group is only shown if at least one of its children is accessible.
 */
export const filterNavByRoles = (
  items: NavigationItem[],
  roles: RoleName[] = [],
): NavigationItem[] => {
  const isHead = roles.includes('HEAD_OF_HR');

  const checkItemAccess = (item: NavigationItem): boolean => {
    if (isHead) return true;
    if (!item.roles || item.roles.length === 0) return true;
    return item.roles.some((r) => roles.includes(r));
  };

  const processItems = (navItems: NavigationItem[]): NavigationItem[] => {
    const filtered: NavigationItem[] = [];

    for (const item of navItems) {
      if (item.children && item.children.length > 0) {
        const filteredChildren = processItems(item.children);
        if (filteredChildren.length > 0) {
          filtered.push({
            ...item,
            children: filteredChildren,
          });
        }
      } else if (checkItemAccess(item)) {
        filtered.push(item);
      }
    }

    return filtered;
  };

  return processItems(items);
};

/**
 * Computes breadcrumb trail for a given pathname.
 */
export const findBreadcrumbTrail = (
  items: NavigationItem[],
  pathname: string,
): NavigationItem[] => {
  for (const item of items) {
    if (item.key === pathname) {
      return [item];
    }
    if (item.children) {
      const subTrail = findBreadcrumbTrail(item.children, pathname);
      if (subTrail.length > 0) {
        return [item, ...subTrail];
      }
    }
  }
  return [];
};

/**
 * Finds a specific navigation item by route key across all levels.
 */
export const findNavItem = (
  items: NavigationItem[],
  pathname: string,
): NavigationItem | undefined => {
  for (const item of items) {
    if (item.key === pathname) {
      return item;
    }
    if (item.children) {
      const match = findNavItem(item.children, pathname);
      if (match) return match;
    }
  }
  return undefined;
};
