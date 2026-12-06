import { Request, Response } from 'express';
import path from 'path';
import { EmployeeStatus, OnboardingStatus, ApplicationStatus, PayrollPeriodStatus } from '@prisma/client';
import { prisma } from '../config/db';
import { createEmployeeSchema, updateEmployeeSchema } from '../validators/employeeValidator';
import { storageService } from '../services/storageService';
import { logAudit } from '../services/auditService';
import { notifyUser } from '../services/notificationService';
import { provisionEmployeeAccount } from '../services/accountProvisioningService';



export const generateUniqueEmployeeId = async (tx?: any): Promise<string> => {
  const client = tx || prisma;
  const employees = await client.employee.findMany({
    select: { employeeId: true }
  });

  let maxNumber = 0;
  for (const emp of employees) {
    const match = emp.employeeId.match(/(\d+)/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxNumber) {
        maxNumber = num;
      }
    }
  }

  let nextNumber = Math.max(maxNumber + 1, 1);
  let candidate = `EMP-${String(nextNumber).padStart(4, '0')}`;
  const existingSet = new Set(employees.map((e: { employeeId: string }) => e.employeeId));
  while (existingSet.has(candidate)) {
    nextNumber++;
    candidate = `EMP-${String(nextNumber).padStart(4, '0')}`;
  }
  return candidate;
};

export const getGeneratedEmployeeId = async (req: Request, res: Response) => {
  try {
    const employeeId = await generateUniqueEmployeeId();
    res.json({ success: true, data: { employeeId } });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const createEmployee = async (req: Request, res: Response) => {
  try {
    const data = createEmployeeSchema.parse(req.body);
    const userId = (req as any).user!.id;

    // IMPORTANT BUSINESS RULE: Only a candidate approved by HEAD_OF_HR may become an employee.
    const application = await prisma.application.findUnique({
      where: { id: data.applicationId },
      include: { candidate: true }
    });

    if (
      !application ||
      (application.status !== ApplicationStatus.APPROVED &&
        application.status !== ApplicationStatus.HIRED)
    ) {
      return res.status(400).json({ error: 'Only a candidate approved by HEAD_OF_HR can become an employee.' });
    }

    // Auto-generate employee ID with unique number if not supplied
    let employeeId = data.employeeId?.trim();
    if (!employeeId) {
      employeeId = await generateUniqueEmployeeId();
    } else {
      // Check unique employeeId
      const existingEmp = await prisma.employee.findUnique({ where: { employeeId } });
      if (existingEmp) {
        return res.status(400).json({ error: 'Employee ID must be unique.' });
      }
    }

    // Create Employee in transaction
    const employee = await prisma.$transaction(async (tx) => {
      const emp = await tx.employee.create({
        data: {
          employeeId,
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          phone: data.phone,
          dateOfBirth: data.dateOfBirth,
          gender: data.gender,
          departmentId: data.departmentId,
          positionId: data.positionId,
          managerId: data.managerId,
          employmentType: data.employmentType || 'FULL_TIME',
          hireDate: data.hireDate,
          status: EmployeeStatus.PENDING_ONBOARDING,
          onboardingStatus: OnboardingStatus.PENDING_ONBOARDING,
        }
      });

      // Position history
      await tx.employeePositionHistory.create({
        data: {
          employeeId: emp.id,
          positionId: emp.positionId,
          departmentId: emp.departmentId,
          startDate: new Date(),
          changedById: userId,
          notes: 'Initial assignment upon hire'
        }
      });

      let salaryToUse = data.baseSalary;
      if (!salaryToUse && data.positionId) {
        const pos = await tx.position.findUnique({ where: { id: data.positionId } });
        if (pos?.salaryMin && pos.salaryMin > 0) {
          salaryToUse = pos.salaryMin;
        }
      }

      if (salaryToUse) {
        await tx.employeeSalaryHistory.create({
          data: {
            employeeId: emp.id,
            baseSalary: salaryToUse,
            effectiveDate: new Date(),
            changeReason: data.baseSalary ? 'Initial Salary' : 'Initial Position Minimum Salary',
            changedById: userId
          }
        });

        await tx.employeeCompensation.upsert({
          where: { employeeId: emp.id },
          create: {
            employeeId: emp.id,
            basicSalary: salaryToUse,
            currency: 'USD',
            effectiveDate: new Date(),
            status: 'ACTIVE'
          },
          update: {
            basicSalary: salaryToUse,
            status: 'ACTIVE'
          }
        });
      }

      await tx.application.update({
        where: { id: data.applicationId },
        data: { status: ApplicationStatus.HIRED }
      });

      return emp;
    });

    await logAudit('EMPLOYEE_CREATED', userId, { employeeId: employee.id, empIdStr: employee.employeeId });

    res.status(201).json(employee);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const getEmployees = async (req: Request, res: Response) => {
  try {
    const employees = await prisma.employee.findMany({
      include: { department: true, position: true }
    });
    res.json(employees);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getLinkedEmployeeForUser = async (user: { id: number; email?: string }) => {
  let linkedEmp = await prisma.employee.findUnique({
    where: { userId: user.id },
  });

  // If not linked by userId, match by email and auto-link
  if (!linkedEmp && user.email) {
    const byEmail = await prisma.employee.findFirst({
      where: { email: user.email },
    });
    if (byEmail && !byEmail.userId) {
      linkedEmp = await prisma.employee.update({
        where: { id: byEmail.id },
        data: { userId: user.id },
      });
    } else if (byEmail) {
      linkedEmp = byEmail;
    }
  }

  return linkedEmp;
};

export const ensureLeaveBalancesForEmployee = async (
  employeeId: number,
  year: number = new Date().getFullYear(),
) => {
  const leaveTypes = await prisma.leaveType.findMany();
  for (const lt of leaveTypes) {
    await prisma.leaveBalance.upsert({
      where: {
        employeeId_leaveTypeId_year: {
          employeeId,
          leaveTypeId: lt.id,
          year,
        },
      },
      update: {},
      create: {
        employeeId,
        leaveTypeId: lt.id,
        year,
        balance: lt.daysAllowed,
        used: 0,
      },
    });
  }
};

export const getMyEmployeeProfile = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) {
      return res.status(404).json({ error: 'Employee profile not found for authenticated user' });
    }

    const employee = await prisma.employee.findUnique({
      where: { id: linkedEmp.id },
      include: {
        department: true,
        position: true,
        manager: {
          select: { id: true, firstName: true, lastName: true, employeeId: true }
        },
        documents: true,
        positionHistory: {
          include: { department: true, position: true },
          orderBy: { startDate: 'desc' }
        },
        salaryHistory: {
          orderBy: { effectiveDate: 'desc' }
        }
      }
    });

    if (!employee) {
      return res.status(404).json({ error: 'Employee profile not found for authenticated user' });
    }

    res.json({ success: true, data: employee });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getEmployeeDashboardSummary = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) {
      return res.status(404).json({ error: 'Employee record not found for authenticated user' });
    }

    const employee = await prisma.employee.findUnique({
      where: { id: linkedEmp.id },
      include: {
        department: true,
        position: true,
        manager: {
          select: { id: true, firstName: true, lastName: true, employeeId: true }
        }
      }
    });

    if (!employee) {
      return res.status(404).json({ error: 'Employee record not found for authenticated user' });
    }

    // Ensure leave balances exist for current year
    const currentYear = new Date().getFullYear();
    await ensureLeaveBalancesForEmployee(employee.id, currentYear);

    // 1. Latest released payslip
    const latestPayslip = await prisma.payroll.findFirst({
      where: {
        employeeId: employee.id,
        payrollPeriod: {
          status: { in: [PayrollPeriodStatus.APPROVED, PayrollPeriodStatus.LOCKED, PayrollPeriodStatus.PAID] }
        }
      },
      include: {
        payrollPeriod: true,
        items: true
      },
      orderBy: {
        payrollPeriod: { startDate: 'desc' }
      }
    });

    // 2. Leave balances for current year
    const leaveBalances = await prisma.leaveBalance.findMany({
      where: {
        employeeId: employee.id,
        year: currentYear
      },
      include: {
        leaveType: true
      }
    });

    // 3. Learning & Development assigned courses
    const trainingAssignments = await prisma.trainingAssignment.findMany({
      where: { employeeId: employee.id },
      include: {
        training: {
          include: {
            category: true,
            sessions: true
          }
        }
      },
      take: 5
    });

    // 4. Performance review & current cycle
    const latestReview = await prisma.performanceReview.findFirst({
      where: { employeeId: employee.id },
      include: {
        cycle: true
      },
      orderBy: { createdAt: 'desc' }
    });

    // 5. Attendance summary for current month
    const startOfMonth = new Date(currentYear, new Date().getMonth(), 1);
    const endOfMonth = new Date(currentYear, new Date().getMonth() + 1, 0, 23, 59, 59);

    const monthlyAttendance = await prisma.attendance.findMany({
      where: {
        employeeId: employee.id,
        date: {
          gte: startOfMonth,
          lte: endOfMonth
        }
      }
    });

    const presentDays = monthlyAttendance.filter(a => a.status === 'PRESENT').length;
    const lateDays = monthlyAttendance.filter(a => a.status === 'LATE').length;
    const totalWorkingMinutes = monthlyAttendance.reduce((acc, curr) => acc + (curr.workingMinutes || 0), 0);
    const totalWorkingHours = Math.round((totalWorkingMinutes / 60) * 10) / 10;

    // Today's attendance (UTC-aligned)
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const tomorrow = new Date(today);
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);

    const todayAttendance = await prisma.attendance.findFirst({
      where: {
        employeeId: employee.id,
        date: { gte: today, lt: tomorrow }
      }
    });

    // 6. Recent notifications
    const recentNotifications = await prisma.notification.findMany({
      where: { recipientId: authUser.id },
      orderBy: { createdAt: 'desc' },
      take: 5
    });

    return res.json({
      success: true,
      data: {
        employee: {
          id: employee.id,
          employeeId: employee.employeeId,
          firstName: employee.firstName,
          lastName: employee.lastName,
          email: employee.email,
          department: employee.department?.name,
          position: employee.position?.title,
          status: employee.status,
          employmentType: employee.employmentType,
          hireDate: employee.hireDate,
        },
        latestPayslip: latestPayslip ? {
          id: latestPayslip.id,
          netSalary: latestPayslip.netSalary,
          basicSalary: latestPayslip.basicSalary,
          grossSalary: latestPayslip.basicSalary + latestPayslip.totalAllowances + latestPayslip.totalOvertime,
          totalAllowances: latestPayslip.totalAllowances,
          totalDeductions: latestPayslip.totalDeductions,
          totalOvertime: latestPayslip.totalOvertime,
          periodName: latestPayslip.payrollPeriod.name,
          periodStatus: latestPayslip.payrollPeriod.status,
          periodStart: latestPayslip.payrollPeriod.startDate,
          periodEnd: latestPayslip.payrollPeriod.endDate,
        } : null,
        leaveBalances: leaveBalances.map(b => ({
          id: b.id,
          leaveType: b.leaveType.name,
          totalDays: b.balance,
          usedDays: b.used,
          remainingDays: Math.max(b.balance - b.used, 0),
          year: b.year
        })),
        trainings: trainingAssignments.map(ta => ({
          assignmentId: ta.id,
          trainingId: ta.training.id,
          title: ta.training.title,
          category: ta.training.category?.name,
          status: ta.training.status,
          assignedAt: ta.assignedAt,
          sessionsCount: ta.training.sessions?.length || 0,
        })),
        performance: latestReview ? {
          reviewId: latestReview.id,
          cycleName: latestReview.cycle?.name,
          cycleStatus: latestReview.cycle?.status,
          reviewStatus: latestReview.status,
          score: latestReview.overallScore,
        } : null,
        attendance: {
          month: new Date().toLocaleString('default', { month: 'long', year: 'numeric' }),
          presentDays,
          lateDays,
          totalWorkingHours,
          todayStatus: todayAttendance?.status || 'NOT_RECORDED',
          checkIn: todayAttendance?.checkIn,
          checkOut: todayAttendance?.checkOut,
        },
        recentNotifications
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const provisionAccount = async (req: Request, res: Response) => {
  try {
    const employeeId = parseInt(req.params.id);
    if (isNaN(employeeId)) {
      return res.status(400).json({ error: 'Invalid employee ID' });
    }
    const initiatorUserId = (req as any).user!.id;
    const result = await provisionEmployeeAccount(employeeId, initiatorUserId);
    res.status(200).json({
      success: true,
      message: 'Employee account provisioned and invitation sent successfully',
      data: result
    });
  } catch (error: any) {
    if (error.statusCode) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    res.status(500).json({ error: error.message });
  }
};

export const getEmployeeById = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    const targetId = parseInt(req.params.id);

    // IDOR & Role Protection:
    // If the authenticated user only has the EMPLOYEE role, they can NEVER query another employee's profile
    const isEmployeeOnly = authUser?.roles?.includes('EMPLOYEE') &&
      !authUser.roles.some((r: string) => r.startsWith('HR_') || r === 'HEAD_OF_HR');
    
    if (isEmployeeOnly) {
      const myEmp = await getLinkedEmployeeForUser(authUser);
      if (!myEmp || myEmp.id !== targetId) {
        return res.status(403).json({ error: 'Forbidden: You cannot access another employee profile' });
      }
    }

    const employee = await prisma.employee.findUnique({
      where: { id: targetId },
      include: {
        department: true,
        position: true,
        documents: true,
        positionHistory: true,
        salaryHistory: true
      }
    });
    if (!employee) return res.status(404).json({ error: 'Not found' });
    res.json(employee);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const uploadDocument = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { documentType } = req.body;
    const userId = (req as any).user!.id;
    
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    if (!documentType) return res.status(400).json({ error: 'Document type is required' });

    const result = await storageService.uploadFile(req.file.buffer, req.file.originalname);

    const document = await prisma.employeeDocument.create({
      data: {
        employeeId: parseInt(id),
        documentType,
        fileName: req.file.originalname,
        storageKey: result.storageKey,
        uploadedById: userId
      }
    });

    await prisma.employee.update({
      where: { id: parseInt(id) },
      data: { onboardingStatus: OnboardingStatus.DOCUMENT_COLLECTION }
    });

    await logAudit('DOCUMENT_UPLOADED', userId, { employeeId: id, documentId: document.id });

    res.status(201).json(document);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const streamEmployeeDocument = async (
  employeeId: number,
  docId: number,
  asAttachment: boolean,
  res: Response,
) => {
  const doc = await prisma.employeeDocument.findFirst({
    where: { id: docId, employeeId },
  });
  if (!doc) {
    return res.status(404).json({ error: 'Document not found' });
  }

  let stream;
  try {
    stream = storageService.getFileStream(doc.storageKey);
  } catch {
    return res.status(404).json({ error: 'Document file not found in storage' });
  }

  const ext = path.extname(doc.fileName || doc.storageKey).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
  const safeName = (doc.fileName || 'document').replace(/["\r\n]/g, '_');

  res.setHeader('Content-Type', contentType);
  res.setHeader(
    'Content-Disposition',
    `${asAttachment ? 'attachment' : 'inline'}; filename="${safeName}"`,
  );

  stream.on('error', () => {
    if (!res.headersSent) {
      res.status(404).json({ error: 'Failed to read document file' });
    }
  });
  stream.pipe(res);
};

export const getEmployeeDocument = async (req: Request, res: Response) => {
  try {
    const employeeId = parseInt(req.params.id, 10);
    const docId = parseInt(req.params.docId, 10);
    if (isNaN(employeeId) || isNaN(docId)) {
      return res.status(400).json({ error: 'Invalid employee or document ID' });
    }
    const asAttachment = req.query.download === '1' || req.query.download === 'true';
    await streamEmployeeDocument(employeeId, docId, asAttachment, res);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getMyDocument = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    const docId = parseInt(req.params.docId, 10);
    if (isNaN(docId)) return res.status(400).json({ error: 'Invalid document ID' });

    const asAttachment = req.query.download === '1' || req.query.download === 'true';
    await streamEmployeeDocument(linkedEmp.id, docId, asAttachment, res);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const completeOnboarding = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user!.id;

    const emp = await prisma.employee.update({
      where: { id: parseInt(id) },
      data: { onboardingStatus: OnboardingStatus.PROFILE_COMPLETED }
    });
    await logAudit('ONBOARDING_COMPLETED', userId, { employeeId: id });
    const hrUsers = await prisma.userRole.findMany({ where: { role: { name: 'HEAD_OF_HR' } } });
    for (const hr of hrUsers) {
      await notifyUser(hr.userId, 'Onboarding Completed', `Employee ${emp.firstName} ${emp.lastName} completed onboarding.`, 'SUCCESS', 'Employee', String(id));
    }
    res.json(emp);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const activateEmployee = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user!.id;
    const empId = parseInt(id);

    const result = await prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({
        where: { id: empId },
        include: { documents: true }
      });

      if (!employee) throw new Error('Not found');

      // Do not activate if required onboarding data is incomplete (e.g., no documents)
      if (employee.documents.length === 0) {
        throw new Error('Onboarding incomplete: Missing required documents.');
      }
      
      if (employee.onboardingStatus !== OnboardingStatus.PROFILE_COMPLETED) {
        throw new Error('Employee onboarding must be marked as PROFILE_COMPLETED first.');
      }

      const updated = await tx.employee.update({
        where: { id: empId },
        data: { status: EmployeeStatus.ACTIVE, onboardingStatus: OnboardingStatus.ACTIVE }
      });

      await tx.employeeStatusHistory.create({
        data: {
          employeeId: empId,
          status: EmployeeStatus.ACTIVE,
          changedById: userId,
          notes: 'Employee activated via onboarding workflow'
        }
      });

      return updated;
    });

    await logAudit('EMPLOYEE_ACTIVATED', userId, { employeeId: id });
    res.json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const updateEmployeePosition = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { departmentId, positionId } = req.body;
    const userId = (req as any).user!.id;
    const empId = parseInt(id);

    const result = await prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: empId } });
      if (!employee) throw new Error('Not found');

      if (departmentId === employee.departmentId && positionId === employee.positionId) {
        return employee;
      }

      const updated = await tx.employee.update({
        where: { id: empId },
        data: {
          ...(departmentId ? { departmentId } : {}),
          ...(positionId ? { positionId } : {})
        }
      });

      // Preserve previous record by ending it
      const currentPosHist = await tx.employeePositionHistory.findFirst({
        where: { employeeId: empId, endDate: null },
        orderBy: { startDate: 'desc' }
      });

      if (currentPosHist) {
        await tx.employeePositionHistory.update({
          where: { id: currentPosHist.id },
          data: { endDate: new Date() }
        });
      }

      // Create new record
      await tx.employeePositionHistory.create({
        data: {
          employeeId: empId,
          departmentId: updated.departmentId,
          positionId: updated.positionId,
          startDate: new Date(),
          changedById: userId
        }
      });

      return updated;
    });

    await logAudit('EMPLOYEE_POSITION_UPDATED', userId, { employeeId: id });
    res.json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// ======================= PHASE 5 SELF-SERVICE CONTROLLERS =======================

export const getMyAttendanceHistory = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    const { startDate, endDate, status } = req.query;
    const where: any = { employeeId: linkedEmp.id };
    if (status) where.status = status as any;
    if (startDate || endDate) {
      where.date = {};
      if (startDate) where.date.gte = new Date(startDate as string);
      if (endDate) where.date.lte = new Date(endDate as string);
    }

    const records = await prisma.attendance.findMany({
      where,
      orderBy: { date: 'desc' },
    });
    res.json(records);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getMyTimesheets = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    const timesheets = await prisma.timesheet.findMany({
      where: { employeeId: linkedEmp.id },
      orderBy: { startDate: 'desc' },
    });
    res.json(timesheets);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getMyShifts = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    const empShift = await prisma.employeeShift.findUnique({
      where: { employeeId: linkedEmp.id },
      include: { shift: true },
    });
    res.json(empShift);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getMyLeaveRequests = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    const requests = await prisma.leaveRequest.findMany({
      where: { employeeId: linkedEmp.id },
      include: {
        leaveType: true,
        approver: {
          select: { id: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(requests);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getMyLeaveBalances = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    const currentYear = new Date().getFullYear();
    // Auto-initialize balances for all configured leave types if not yet created
    await ensureLeaveBalancesForEmployee(linkedEmp.id, currentYear);

    const balances = await prisma.leaveBalance.findMany({
      where: {
        employeeId: linkedEmp.id,
        year: currentYear,
      },
      include: {
        leaveType: true,
      },
      orderBy: { year: 'desc' },
    });
    res.json(balances);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const cancelMyLeaveRequest = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    const id = parseInt(req.params.id);
    const leaveRequest = await prisma.leaveRequest.findUnique({
      where: { id },
      include: { leaveType: true },
    });

    if (!leaveRequest) return res.status(404).json({ error: 'Leave request not found' });
    if (leaveRequest.employeeId !== linkedEmp.id) {
      return res.status(403).json({ error: 'Forbidden: Cannot cancel another employee leave request' });
    }

    if (leaveRequest.status !== 'SUBMITTED' && leaveRequest.status !== 'DRAFT') {
      return res.status(400).json({ error: `Cannot cancel leave request in ${leaveRequest.status} status` });
    }

    const updated = await prisma.leaveRequest.update({
      where: { id },
      data: { status: 'CANCELLED' },
      include: { leaveType: true },
    });

    await logAudit('LEAVE_CANCELLED', authUser.id, { leaveRequestId: id });
    res.json({ success: true, data: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getMyOvertimeRequests = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    const requests = await prisma.overtimeRequest.findMany({
      where: { employeeId: linkedEmp.id },
      include: {
        approver: {
          select: { id: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(requests);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const cancelMyOvertimeRequest = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    const id = parseInt(req.params.id);
    const overtimeRequest = await prisma.overtimeRequest.findUnique({ where: { id } });

    if (!overtimeRequest) return res.status(404).json({ error: 'Overtime request not found' });
    if (overtimeRequest.employeeId !== linkedEmp.id) {
      return res.status(403).json({ error: 'Forbidden: Cannot cancel another employee overtime request' });
    }

    if (overtimeRequest.status !== 'SUBMITTED' && overtimeRequest.status !== 'DRAFT') {
      return res.status(400).json({ error: `Cannot cancel overtime request in ${overtimeRequest.status} status` });
    }

    const updated = await prisma.overtimeRequest.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    await logAudit('OVERTIME_CANCELLED', authUser.id, { overtimeRequestId: id });
    res.json({ success: true, data: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const updateMyProfile = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) return res.status(404).json({ error: 'Employee not found' });

    // Restrict editable fields: only phone, gender are permitted
    // Sensitive employment fields (department, position, basicSalary, status, hireDate) CANNOT be updated
    const { phone, gender } = req.body;
    const updated = await prisma.employee.update({
      where: { id: linkedEmp.id },
      data: {
        ...(phone !== undefined ? { phone } : {}),
        ...(gender !== undefined ? { gender } : {}),
      },
      include: {
        department: true,
        position: true,
        documents: true,
      },
    });

    await logAudit('EMPLOYEE_PROFILE_UPDATED', authUser.id, { employeeId: linkedEmp.id });
    res.json({ success: true, data: updated });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};
