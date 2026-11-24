import { Request, Response } from 'express';
import { prisma } from '../config/db';
import { logAudit } from '../services/auditService';
import { notifyUser } from '../services/notificationService';
import { getLinkedEmployeeForUser } from './employeeController';
import { 
  createTrainingCategorySchema, 
  updateTrainingCategorySchema,
  createTrainingSchema, 
  updateTrainingSchema,
  createTrainingPlanSchema,
  assignTrainingSchema,
  createTrainingSessionSchema,
  markAttendanceSchema,
  evaluateTrainingSchema,
  updateEmployeeSkillSchema,
  updateTrainingStatusSchema,
  updateTrainingPlanStatusSchema,
} from '../validators/lndValidator';

// Categories
export const createCategory = async (req: Request, res: Response) => {
  try {
    const data = createTrainingCategorySchema.parse(req.body);
    const userId = (req as any).user!.id;

    const category = await prisma.trainingCategory.create({ data });
    await logAudit('LND_CATEGORY_CREATED', userId, { categoryId: category.id });
    res.status(201).json(category);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const updateCategory = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const data = updateTrainingCategorySchema.parse(req.body);
    const userId = (req as any).user!.id;
    const categoryId = parseInt(id, 10);

    const existing = await prisma.trainingCategory.findUnique({
      where: { id: categoryId },
    });
    if (!existing) {
      return res.status(404).json({ error: 'Training category not found' });
    }

    if (data.name && data.name !== existing.name) {
      const duplicate = await prisma.trainingCategory.findUnique({
        where: { name: data.name },
      });
      if (duplicate) {
        return res.status(400).json({ error: 'A category with this name already exists' });
      }
    }

    const updated = await prisma.trainingCategory.update({
      where: { id: categoryId },
      data,
      include: {
        _count: {
          select: { trainings: true },
        },
      },
    });

    await logAudit('LND_CATEGORY_UPDATED', userId, { categoryId: updated.id });
    res.json(updated);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const deleteCategory = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user!.id;
    const categoryId = parseInt(id, 10);

    const category = await prisma.trainingCategory.findUnique({
      where: { id: categoryId },
      include: {
        _count: {
          select: { trainings: true },
        },
      },
    });

    if (!category) {
      return res.status(404).json({ error: 'Training category not found' });
    }

    if (category._count.trainings > 0) {
      return res.status(400).json({
        error: `Cannot delete category "${category.name}" because it has ${category._count.trainings} course(s) assigned. Please reassign or delete the courses first.`,
      });
    }

    await prisma.trainingCategory.delete({
      where: { id: categoryId },
    });

    await logAudit('LND_CATEGORY_DELETED', userId, { categoryId, categoryName: category.name });
    res.json({ message: 'Training category deleted successfully', id: categoryId });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const listCategories = async (req: Request, res: Response) => {
  try {
    const categories = await prisma.trainingCategory.findMany({
      include: {
        _count: {
          select: { trainings: true },
        },
      },
      orderBy: { name: 'asc' },
    });
    res.json(categories);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

// Trainings
export const createTraining = async (req: Request, res: Response) => {
  try {
    const data = createTrainingSchema.parse(req.body);
    const userId = (req as any).user!.id;

    if (data.startDate && data.endDate && new Date(data.endDate) < new Date(data.startDate)) {
      return res.status(400).json({ error: 'End date must be on or after start date' });
    }

    // Verify category exists
    const category = await prisma.trainingCategory.findUnique({
      where: { id: data.categoryId },
    });
    if (!category) {
      return res.status(400).json({ error: 'Selected training category does not exist' });
    }

    // Verify department exists if provided
    if (data.departmentId) {
      const dept = await prisma.department.findUnique({
        where: { id: data.departmentId },
      });
      if (!dept) {
        return res.status(400).json({ error: 'Selected department does not exist' });
      }
    }

    const training = await prisma.training.create({
      data: {
        title: data.title,
        description: data.description || null,
        categoryId: data.categoryId,
        departmentId: data.departmentId || null,
        provider: data.provider || null,
        type: data.type,
        capacity: data.capacity !== undefined && data.capacity !== null ? data.capacity : null,
        cost: data.cost !== undefined && data.cost !== null ? data.cost : null,
        startDate: data.startDate ? new Date(data.startDate) : null,
        endDate: data.endDate ? new Date(data.endDate) : null,
      },
      include: {
        category: true,
        department: true,
        _count: {
          select: {
            assignments: true,
            sessions: true,
            evaluations: true,
          },
        },
      },
    });
    await logAudit('LND_TRAINING_CREATED', userId, { trainingId: training.id, departmentId: training.departmentId });
    res.status(201).json(training);
  } catch (error: any) {
    const errorMsg = error?.issues?.[0]?.message || error.message || 'Failed to create training course';
    res.status(400).json({ error: errorMsg, message: errorMsg });
  }
};

export const listTrainings = async (req: Request, res: Response) => {
  try {
    const { departmentId } = req.query;
    const where: any = {};
    if (departmentId !== undefined && departmentId !== '') {
      const parsedId = parseInt(departmentId as string, 10);
      if (!isNaN(parsedId)) {
        where.OR = [
          { departmentId: parsedId },
          { departmentId: null }
        ];
      }
    }

    const trainings = await prisma.training.findMany({
      where,
      include: {
        category: true,
        department: true,
        _count: {
          select: {
            assignments: true,
            sessions: true,
            evaluations: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(trainings);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getTrainingById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const training = await prisma.training.findUnique({
      where: { id: parseInt(id, 10) },
      include: {
        category: true,
        department: true,
        plans: true,
        sessions: {
          include: {
            attendances: {
              include: {
                employee: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    employeeId: true,
                    department: true,
                  },
                },
              },
            },
          },
          orderBy: { date: 'asc' },
        },
        assignments: {
          include: {
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                employeeId: true,
                department: true,
                position: true,
              },
            },
          },
        },
        evaluations: {
          include: {
            evaluator: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                employeeId: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!training) return res.status(404).json({ error: 'Training course not found' });
    res.json(training);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const updateTraining = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const data = updateTrainingSchema.parse(req.body);
    const userId = (req as any).user!.id;
    const trainingId = parseInt(id, 10);

    const existing = await prisma.training.findUnique({
      where: { id: trainingId },
    });

    if (!existing) {
      return res.status(404).json({ error: 'Training not found' });
    }

    if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
      if (data.categoryId !== undefined && data.categoryId !== existing.categoryId) {
        return res.status(400).json({ error: `Cannot change category of a ${existing.status.toLowerCase()} course` });
      }
      if (data.capacity !== undefined && data.capacity !== existing.capacity) {
        return res.status(400).json({ error: `Cannot modify capacity of a ${existing.status.toLowerCase()} course` });
      }
      if (data.startDate !== undefined || data.endDate !== undefined) {
        return res.status(400).json({ error: `Cannot modify dates of a ${existing.status.toLowerCase()} course` });
      }
    }

    const start = data.startDate !== undefined ? (data.startDate ? new Date(data.startDate) : null) : existing.startDate;
    const end = data.endDate !== undefined ? (data.endDate ? new Date(data.endDate) : null) : existing.endDate;

    if (start && end && end < start) {
      return res.status(400).json({ error: 'End date must be on or after start date' });
    }

    const updated = await prisma.training.update({
      where: { id: trainingId },
      data: {
        title: data.title !== undefined ? data.title : undefined,
        description: data.description !== undefined ? (data.description || null) : undefined,
        categoryId: data.categoryId !== undefined ? data.categoryId : undefined,
        departmentId: data.departmentId !== undefined ? (data.departmentId || null) : undefined,
        provider: data.provider !== undefined ? (data.provider || null) : undefined,
        type: data.type !== undefined ? data.type : undefined,
        capacity: data.capacity !== undefined ? (data.capacity || null) : undefined,
        cost: data.cost !== undefined ? (data.cost || null) : undefined,
        startDate: data.startDate !== undefined ? (data.startDate ? new Date(data.startDate) : null) : undefined,
        endDate: data.endDate !== undefined ? (data.endDate ? new Date(data.endDate) : null) : undefined,
      },
      include: {
        category: true,
        department: true,
        _count: {
          select: {
            assignments: true,
            sessions: true,
            evaluations: true,
          },
        },
      },
    });

    await logAudit('LND_TRAINING_UPDATED', userId, { trainingId: updated.id });
    res.json(updated);
  } catch (error: any) {
    const errorMsg = error?.issues?.[0]?.message || error.message || 'Failed to update training course';
    res.status(400).json({ error: errorMsg, message: errorMsg });
  }
};

export const updateTrainingStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = updateTrainingStatusSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const existing = await prisma.training.findUnique({ where: { id: parseInt(id, 10) } });
    if (!existing) return res.status(404).json({ error: 'Training not found' });

    const training = await prisma.training.update({
      where: { id: parseInt(id, 10) },
      data: { status },
      include: {
        category: true,
        department: true,
        _count: {
          select: {
            assignments: true,
            sessions: true,
            evaluations: true,
          },
        },
      },
    });

    await logAudit('LND_TRAINING_STATUS_UPDATED', userId, { trainingId: training.id, status });
    res.json(training);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const joinTraining = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });
    const userId = authUser.id;
    const trainingId = parseInt(id, 10);

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) {
      return res.status(400).json({ error: 'No employee record linked to your user account' });
    }

    const employee = await prisma.employee.findUnique({
      where: { id: linkedEmp.id },
      include: { department: true }
    });

    if (!employee) {
      return res.status(400).json({ error: 'No employee record linked to your user account' });
    }

    const training = await prisma.training.findUnique({
      where: { id: trainingId },
      include: {
        department: true,
        sessions: true,
        _count: { select: { assignments: true } }
      }
    });

    if (!training) {
      return res.status(404).json({ error: 'Training course not found' });
    }

    if (training.status === 'CANCELLED') {
      return res.status(400).json({ error: 'Cannot join a cancelled course' });
    }

    if (training.capacity && training._count.assignments >= training.capacity) {
      return res.status(400).json({ error: 'This course has reached its maximum seat capacity' });
    }

    const assignment = await prisma.trainingAssignment.upsert({
      where: {
        trainingId_employeeId: {
          trainingId,
          employeeId: employee.id
        }
      },
      update: {},
      create: {
        trainingId,
        employeeId: employee.id
      }
    });

    // Auto-register to any existing sessions for this course
    for (const session of training.sessions) {
      await prisma.trainingAttendance.upsert({
        where: {
          sessionId_employeeId: {
            sessionId: session.id,
            employeeId: employee.id
          }
        },
        update: {},
        create: {
          sessionId: session.id,
          employeeId: employee.id,
          status: 'REGISTERED'
        }
      });
    }

    await logAudit('LND_TRAINING_JOINED', userId, {
      trainingId,
      employeeId: employee.id,
      courseTitle: training.title
    });

    res.status(200).json({
      message: `Successfully joined ${training.title}`,
      assignment
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// Training Plans
export const createTrainingPlan = async (req: Request, res: Response) => {
  try {
    const data = createTrainingPlanSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const plan = await prisma.trainingPlan.create({
      data: {
        ...data,
        plannedDate: data.plannedDate ? new Date(data.plannedDate) : undefined,
      },
      include: {
        training: {
          include: { category: true, department: true },
        },
      },
    });
    await logAudit('LND_PLAN_CREATED', userId, { planId: plan.id });
    res.status(201).json(plan);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const listTrainingPlans = async (req: Request, res: Response) => {
  try {
    const plans = await prisma.trainingPlan.findMany({
      include: {
        training: {
          include: { category: true, department: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(plans);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const updateTrainingPlanStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = updateTrainingPlanStatusSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const existing = await prisma.trainingPlan.findUnique({ where: { id: parseInt(id, 10) } });
    if (!existing) return res.status(404).json({ error: 'Training plan not found' });

    const plan = await prisma.trainingPlan.update({
      where: { id: parseInt(id, 10) },
      data: { status },
      include: {
        training: {
          include: { category: true, department: true },
        },
      },
    });

    await logAudit('LND_PLAN_STATUS_UPDATED', userId, { planId: plan.id, status });
    res.json(plan);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// Assignments
export const assignEmployees = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { employeeIds } = assignTrainingSchema.parse(req.body);
    const userId = (req as any).user!.id;
    const trainingId = parseInt(id, 10);

    const assignments = await prisma.$transaction(
      employeeIds.map((empId) =>
        prisma.trainingAssignment.upsert({
          where: { trainingId_employeeId: { trainingId, employeeId: empId } },
          update: {},
          create: { trainingId, employeeId: empId },
        })
      )
    );

    await logAudit('LND_TRAINING_ASSIGNED', userId, { trainingId, count: assignments.length });
    for (const empId of employeeIds) {
      const uEmp = await prisma.employee.findUnique({ where: { id: empId } });
      if (uEmp?.userId) {
        await notifyUser(
          uEmp.userId,
          'Training Assigned',
          `You have been assigned to training ${trainingId}.`,
          'INFO',
          'Training',
          String(trainingId),
        );
      }
    }
    res.status(201).json(assignments);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// Sessions & Attendance
export const createSession = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const data = createTrainingSessionSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const session = await prisma.trainingSession.create({
      data: {
        trainingId: parseInt(id, 10),
        title: data.title,
        date: new Date(data.date),
        location: data.location,
      },
      include: {
        attendances: true,
      },
    });

    await logAudit('LND_SESSION_CREATED', userId, { sessionId: session.id });
    res.status(201).json(session);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const listTrainingSessions = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const sessions = await prisma.trainingSession.findMany({
      where: { trainingId: parseInt(id, 10) },
      include: {
        attendances: {
          include: {
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                employeeId: true,
              },
            },
          },
        },
      },
      orderBy: { date: 'asc' },
    });
    res.json(sessions);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const listSessionAttendance = async (req: Request, res: Response) => {
  try {
    const { sessionId } = req.params;
    const sId = parseInt(sessionId, 10);
    const session = await prisma.trainingSession.findUnique({
      where: { id: sId },
      include: {
        training: {
          include: {
            assignments: true,
          },
        },
      },
    });

    if (!session) return res.status(404).json({ error: 'Session not found' });

    // Auto-synchronize enrolled employees so they appear in the attendance roster:
    if (session.training?.assignments && session.training.assignments.length > 0) {
      await prisma.$transaction(
        session.training.assignments.map((a) =>
          prisma.trainingAttendance.upsert({
            where: {
              sessionId_employeeId: {
                sessionId: sId,
                employeeId: a.employeeId,
              },
            },
            update: {},
            create: {
              sessionId: sId,
              employeeId: a.employeeId,
              status: 'REGISTERED',
            },
          })
        )
      );
    }

    const attendances = await prisma.trainingAttendance.findMany({
      where: { sessionId: sId },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
            department: true,
          },
        },
      },
      orderBy: { employee: { firstName: 'asc' } },
    });
    res.json(attendances);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const markAttendance = async (req: Request, res: Response) => {
  try {
    const { sessionId } = req.params;
    const data = markAttendanceSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const attendance = await prisma.trainingAttendance.upsert({
      where: { sessionId_employeeId: { sessionId: parseInt(sessionId, 10), employeeId: data.employeeId } },
      update: {
        status: data.status,
        attendedAt: data.status === 'ATTENDED' ? new Date() : null,
      },
      create: {
        sessionId: parseInt(sessionId, 10),
        employeeId: data.employeeId,
        status: data.status,
        attendedAt: data.status === 'ATTENDED' ? new Date() : undefined,
      },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
          },
        },
      },
    });

    await logAudit('LND_ATTENDANCE_MARKED', userId, { attendanceId: attendance.id });
    res.json(attendance);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// Course Evaluations
export const listEvaluations = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const evaluations = await prisma.trainingEvaluation.findMany({
      where: { trainingId: parseInt(id, 10) },
      include: {
        evaluator: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(evaluations);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const evaluateTraining = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const data = evaluateTrainingSchema.parse(req.body);
    const userId = (req as any).user!.id;
    const userRoles = (req as any).user?.roles || [];
    const isEmployeeOnly =
      userRoles.includes('EMPLOYEE') &&
      !userRoles.some((r: string) => r.startsWith('HR_') || r === 'HEAD_OF_HR');

    let effectiveEvaluatorId = data.evaluatorId;
    if (isEmployeeOnly) {
      const authUser = (req as any).user;
      const myEmp = await getLinkedEmployeeForUser(authUser);
      if (!myEmp) {
        return res.status(403).json({ error: 'No employee record linked to user' });
      }
      effectiveEvaluatorId = myEmp.id;

      // Verify enrolled in course
      const isEnrolled = await prisma.trainingAssignment.findUnique({
        where: {
          trainingId_employeeId: {
            trainingId: parseInt(id, 10),
            employeeId: myEmp.id,
          },
        },
      });
      if (!isEnrolled) {
        return res.status(403).json({ error: 'You are not enrolled in this training course' });
      }
    }

    // Prevent accidental duplicate evaluation
    const existing = await prisma.trainingEvaluation.findFirst({
      where: {
        trainingId: parseInt(id, 10),
        evaluatorId: effectiveEvaluatorId,
      },
    });
    if (existing) {
      return res.status(400).json({ error: 'You have already submitted an evaluation for this training course' });
    }

    const evalRec = await prisma.trainingEvaluation.create({
      data: {
        trainingId: parseInt(id, 10),
        ...data,
        evaluatorId: effectiveEvaluatorId,
      },
      include: {
        evaluator: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
          },
        },
      },
    });

    await logAudit('LND_EVALUATION_SUBMITTED', userId, { evaluationId: evalRec.id });
    res.status(201).json(evalRec);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// Employee Skills Matrix
export const getEmployeeSkills = async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    const skills = await prisma.employeeSkill.findMany({
      where: { employeeId: parseInt(employeeId, 10) },
      orderBy: { acquiredAt: 'desc' },
    });
    res.json(skills);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getAllSkills = async (req: Request, res: Response) => {
  try {
    const skills = await prisma.employeeSkill.findMany({
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
            department: true,
            position: true,
          },
        },
      },
      orderBy: { acquiredAt: 'desc' },
    });
    res.json(skills);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const updateSkill = async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    const data = updateEmployeeSkillSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const skill = await prisma.employeeSkill.upsert({
      where: { employeeId_skillName: { employeeId: parseInt(employeeId, 10), skillName: data.skillName } },
      update: { level: data.level, acquiredAt: new Date() },
      create: { employeeId: parseInt(employeeId, 10), skillName: data.skillName, level: data.level },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
          },
        },
      },
    });

    await logAudit('LND_SKILL_UPDATED', userId, { skillId: skill.id });
    res.json(skill);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// ==========================================
// Employee Self-Service (ESS) Learning APIs
// ==========================================

export const getMyLearning = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const linkedEmp = await getLinkedEmployeeForUser(authUser);
    if (!linkedEmp) {
      return res.status(404).json({ error: 'Employee record not found for authenticated user' });
    }

    const employee = await prisma.employee.findUnique({
      where: { id: linkedEmp.id },
      include: { department: true }
    });

    if (!employee) {
      return res.status(404).json({ error: 'Employee record not found for authenticated user' });
    }

    // 1. All assignments for this employee
    const assignments = await prisma.trainingAssignment.findMany({
      where: { employeeId: employee.id },
      include: {
        training: {
          include: {
            category: true,
            department: true,
            sessions: {
              include: {
                attendances: {
                  where: { employeeId: employee.id }
                }
              },
              orderBy: { date: 'asc' }
            },
            evaluations: {
              where: { evaluatorId: employee.id }
            }
          }
        }
      },
      orderBy: { assignedAt: 'desc' }
    });

    // 2. Format assigned trainings with progress, attendance, and evaluation status
    const assignedTrainings = assignments.map(a => {
      const t = a.training;
      const totalSessions = t.sessions.length;
      const attendedSessions = t.sessions.filter(s => s.attendances.some(att => att.status === 'ATTENDED')).length;
      const progress = totalSessions > 0 ? Math.round((attendedSessions / totalSessions) * 100) : (t.status === 'COMPLETED' ? 100 : 0);
      const isCompleted = t.status === 'COMPLETED' || (totalSessions > 0 && attendedSessions === totalSessions);
      const evaluation = t.evaluations[0] || null;

      return {
        assignmentId: a.id,
        trainingId: t.id,
        title: t.title,
        description: t.description,
        category: t.category?.name || 'General',
        categoryId: t.categoryId,
        provider: t.provider,
        type: t.type,
        capacity: t.capacity,
        startDate: t.startDate,
        endDate: t.endDate,
        status: t.status,
        assignedAt: a.assignedAt,
        totalSessions,
        attendedSessions,
        progress,
        isCompleted,
        evaluation: evaluation ? {
          id: evaluation.id,
          rating: evaluation.rating,
          feedback: evaluation.feedback,
          comments: evaluation.comments,
          createdAt: evaluation.createdAt
        } : null,
        sessions: t.sessions.map(s => {
          const myAttendance = s.attendances[0];
          return {
            id: s.id,
            title: s.title,
            date: s.date,
            location: s.location,
            attendanceStatus: myAttendance?.status || 'REGISTERED',
            attendedAt: myAttendance?.attendedAt || null
          };
        })
      };
    });

    // 3. Upcoming training sessions for this employee
    const now = new Date();
    const upcomingSessions: any[] = [];
    assignedTrainings.forEach(at => {
      at.sessions.forEach(s => {
        if (new Date(s.date) >= now) {
          upcomingSessions.push({
            ...s,
            trainingId: at.trainingId,
            trainingTitle: at.title,
            category: at.category
          });
        }
      });
    });
    upcomingSessions.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // 4. Available trainings to browse and enroll (ACTIVE, not cancelled, not already assigned, within capacity)
    const assignedTrainingIds = assignments.map(a => a.trainingId);
    const availableTrainingsList = await prisma.training.findMany({
      where: {
        id: { notIn: assignedTrainingIds.length > 0 ? assignedTrainingIds : [-1] },
        status: { in: ['ACTIVE', 'DRAFT'] }
      },
      include: {
        category: true,
        department: true,
        sessions: { orderBy: { date: 'asc' } },
        _count: { select: { assignments: true } }
      },
      orderBy: { createdAt: 'desc' }
    });

    const availableTrainings = availableTrainingsList.map(t => ({
      id: t.id,
      title: t.title,
      description: t.description,
      category: t.category?.name || 'General',
      categoryId: t.categoryId,
      provider: t.provider,
      type: t.type,
      capacity: t.capacity,
      enrolledCount: t._count.assignments,
      seatsRemaining: t.capacity ? Math.max(t.capacity - t._count.assignments, 0) : null,
      startDate: t.startDate,
      endDate: t.endDate,
      status: t.status,
      sessionsCount: t.sessions.length
    }));

    // 5. Training History (all sessions where attendance was marked, and completed courses)
    const attendances = await prisma.trainingAttendance.findMany({
      where: { employeeId: employee.id },
      include: {
        session: {
          include: {
            training: {
              include: { category: true }
            }
          }
        }
      },
      orderBy: { session: { date: 'desc' } }
    });

    const trainingHistory = attendances.map(att => ({
      id: att.id,
      sessionId: att.sessionId,
      sessionTitle: att.session.title,
      sessionDate: att.session.date,
      location: att.session.location,
      trainingId: att.session.trainingId,
      trainingTitle: att.session.training.title,
      category: att.session.training.category?.name,
      status: att.status,
      attendedAt: att.attendedAt
    }));

    // 6. Verified Employee Skills
    const skills = await prisma.employeeSkill.findMany({
      where: { employeeId: employee.id },
      orderBy: { acquiredAt: 'desc' }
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
          department: employee.department?.name
        },
        assignedTrainings,
        upcomingSessions,
        availableTrainings,
        trainingHistory,
        skills
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const submitEmployeeEvaluation = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });
    const userId = authUser.id;

    const employee = await getLinkedEmployeeForUser(authUser);
    if (!employee) {
      return res.status(404).json({ error: 'Employee record not found for authenticated user' });
    }

    const trainingId = parseInt(req.params.id, 10);
    const { rating, feedback, comments } = req.body;

    if (!rating || typeof rating !== 'number' || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
    }

    // Verify employee is assigned to this training
    const assignment = await prisma.trainingAssignment.findUnique({
      where: {
        trainingId_employeeId: {
          trainingId,
          employeeId: employee.id
        }
      }
    });

    if (!assignment) {
      return res.status(403).json({ error: 'You are not enrolled in this training course' });
    }

    // Check duplicate evaluation
    const existing = await prisma.trainingEvaluation.findFirst({
      where: {
        trainingId,
        evaluatorId: employee.id
      }
    });

    if (existing) {
      return res.status(400).json({ error: 'You have already submitted an evaluation for this training course' });
    }

    const evaluation = await prisma.trainingEvaluation.create({
      data: {
        trainingId,
        evaluatorId: employee.id,
        rating,
        feedback: feedback || null,
        comments: comments || null
      },
      include: {
        training: {
          select: { id: true, title: true }
        }
      }
    });

    await logAudit('LND_EVALUATION_SUBMITTED', userId, {
      trainingId,
      evaluationId: evaluation.id,
      rating
    });

    res.status(201).json({
      success: true,
      message: 'Evaluation submitted successfully',
      data: evaluation
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};
