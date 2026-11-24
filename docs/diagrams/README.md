# HRMS Diagrams & Architecture Documentation

This directory contains visual diagrams depicting the end-to-end business operations, system data flows, and containerized system architecture of the enterprise Human Resource Management System (HRMS).

---

## 1. Business Workflow (Whole Application)

Covers the complete employee lifecycle from recruitment and organizational management to daily attendance, monthly payroll processing, appraisals, and employee self-service.

![Business Workflow](business_workflow.png)

### Key Workflows:
1. **Talent Acquisition & Onboarding**: Requisition creation, applicant pipeline tracking, interview evaluation, job offers, and automated user provisioning.
2. **Time & Attendance / Leave Lifecycle**: Daily timestamped check-in/check-out, anomaly detection, leave quota validation, and multi-tier approval.
3. **Monthly Payroll Processing**: Synchronizes attendance and leave records, runs batch calculation (base, overtime, deductions, tax), multi-tier HR review, formal lock, and digital payslip release.
4. **Performance Appraisal & Goals**: Objective cycles, SMART goal assignments, self-assessments, supervisor reviews, and employee sign-off.
5. **Learning & Professional Growth**: Course cataloging, training plans, targeted employee assignment, attendance logs, and certification tracking.
6. **Unified Employee Self-Service (ESS)**: Direct, live access for employees to download payslips, clock in/out, file leaves, complete reviews, and receive instant push notifications.

---

## 2. System Workflow & Data Flow

Illustrates the end-to-end data pipeline across actors, API endpoints, controller execution, security guards, and database transactions.

![System Workflow](system_workflow.png)

### Flow Highlights:
- **Authentication & RBAC**: Dual JWT tokens (short-lived access + refresh tokens) paired with granular role-based authorization matrix across 8 distinct roles.
- **Tenant Isolation**: Employee Self-Service routes resolve employee identity exclusively from the authenticated session context (`req.user.id`), preventing unauthorized horizontal access.
- **Real-Time WebSocket Events**: Instant broadcast of payroll releases, leave request status updates, training assignments, and performance reviews.

---

## 3. Full-Stack System Architecture

Visualizes the multi-tier containerized topology orchestrating the client presentation, reverse proxy ingress, application business layer, and persistent database.

![System Architecture](system_architecture.png)

### Architecture Highlights:
- **Client Tier**: Responsive React 18 SPA built with TypeScript, Vite, and TailwindCSS.
- **Ingress Tier**: Nginx Alpine serving production static bundles, handling SPA fallback routing, and proxying `/api/` traffic and `/ws` WebSocket connections.
- **Application Tier**: Node.js 20 Alpine running Express with security middleware (Helmet, CORS, Morgan, Zod validators, JWT/RBAC filters) and domain-specific controllers.
- **Persistence Tier**: PostgreSQL 15 Alpine managed via Prisma ORM with connection pooling, migrations, and automatic master seeding.
- **Orchestration**: Single-command execution via root `docker-compose.yml` on isolated bridge network `hrms-network`.
