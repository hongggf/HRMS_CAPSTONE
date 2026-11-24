import { Request, Response } from 'express';
import { ReviewStatus } from '@prisma/client';
import { prisma } from '../config/db';
import { createCycleSchema, createGoalSchema, createReviewSchema, submitReviewSchema } from '../validators/performanceValidator';
import { logAudit } from '../services/auditService';
import { notifyUser } from '../services/notificationService';
import { getLinkedEmployeeForUser } from './employeeController';

// Cycle Management
export const getCycles = async (req: Request, res: Response) => {
  try {
    const cycles = await prisma.performanceCycle.findMany({
      include: {
        _count: {
          select: { reviews: true, goals: true },
        },
      },
      orderBy: { startDate: 'desc' },
    });
    res.json(cycles);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const createCycle = async (req: Request, res: Response) => {
  try {
    const data = createCycleSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const cycle = await prisma.performanceCycle.create({
      data: {
        name: data.name,
        description: data.description,
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        status: 'DRAFT',
      },
    });

    await logAudit('PERFORMANCE_CYCLE_CREATED', userId, { cycleId: cycle.id });
    res.status(201).json(cycle);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// Goal Management
export const getGoals = async (req: Request, res: Response) => {
  try {
    const { cycleId, employeeId } = req.query;
    const where: any = {};
    if (cycleId) where.cycleId = parseInt(cycleId as string, 10);
    if (employeeId) where.employeeId = parseInt(employeeId as string, 10);

    const goals = await prisma.goal.findMany({
      where,
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
          },
        },
        kpis: {
          include: {
            kpi: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(goals);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const createGoal = async (req: Request, res: Response) => {
  try {
    const data = createGoalSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const goal = await prisma.goal.create({
      data: {
        cycleId: data.cycleId,
        employeeId: data.employeeId,
        title: data.title,
        description: data.description,
        weight: data.weight,
        target: data.target,
        measurement: data.measurement,
        dueDate: new Date(data.dueDate),
        status: 'DRAFT',
      },
    });

    await logAudit('PERFORMANCE_GOAL_CREATED', userId, { goalId: goal.id });
    res.status(201).json(goal);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// KPI Management
export const getKPIs = async (req: Request, res: Response) => {
  try {
    const kpis = await prisma.kPI.findMany({
      orderBy: { name: 'asc' },
    });
    res.json(kpis);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const createKPI = async (req: Request, res: Response) => {
  try {
    const { name, description, metric } = req.body;
    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'KPI name is required' });
    }
    const userId = (req as any).user!.id;

    const kpi = await prisma.kPI.create({
      data: { name, description, metric },
    });

    await logAudit('PERFORMANCE_KPI_CREATED', userId, { kpiId: kpi.id });
    res.status(201).json(kpi);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const assignKPI = async (req: Request, res: Response) => {
  try {
    const { goalId } = req.params;
    const { kpiId, targetValue } = req.body;
    const userId = (req as any).user!.id;

    const assignment = await prisma.employeeGoal.create({
      data: {
        goalId: parseInt(goalId, 10),
        kpiId: parseInt(kpiId, 10),
        targetValue,
      },
    });

    await logAudit('PERFORMANCE_KPI_ASSIGNED', userId, { goalId, kpiId });
    res.status(201).json(assignment);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// Review Management
export const getReviews = async (req: Request, res: Response) => {
  try {
    const { cycleId, employeeId, status } = req.query;
    const where: any = {};
    if (cycleId) where.cycleId = parseInt(cycleId as string, 10);
    if (employeeId) where.employeeId = parseInt(employeeId as string, 10);
    if (status) where.status = status as ReviewStatus;

    const reviews = await prisma.performanceReview.findMany({
      where,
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
        reviewer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
          },
        },
        cycle: true,
        ratings: {
          include: {
            goal: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(reviews);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getReviewById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const review = await prisma.performanceReview.findUnique({
      where: { id: parseInt(id, 10) },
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
        reviewer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeId: true,
          },
        },
        cycle: true,
        ratings: {
          include: {
            goal: true,
          },
        },
        feedbacks: {
          include: {
            provider: {
              select: {
                id: true,
                email: true,
              },
            },
          },
        },
      },
    });

    if (!review) return res.status(404).json({ error: 'Review not found' });
    res.json(review);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const createReview = async (req: Request, res: Response) => {
  try {
    const data = createReviewSchema.parse(req.body);
    const userId = (req as any).user!.id;

    // Check duplicate review for employee in cycle
    const existing = await prisma.performanceReview.findFirst({
      where: {
        cycleId: data.cycleId,
        employeeId: data.employeeId,
      },
    });
    if (existing) {
      return res.status(400).json({ error: 'A review already exists for this employee in this cycle' });
    }

    const review = await prisma.performanceReview.create({
      data: {
        cycleId: data.cycleId,
        employeeId: data.employeeId,
        reviewerId: data.reviewerId,
        status: 'DRAFT',
      },
    });

    await logAudit('PERFORMANCE_REVIEW_CREATED', userId, { reviewId: review.id });
    res.status(201).json(review);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const evaluateReview = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const data = submitReviewSchema.parse(req.body);
    const userId = (req as any).user!.id;

    const review = await prisma.performanceReview.findUnique({ where: { id: parseInt(id, 10) } });
    if (!review) return res.status(404).json({ error: 'Review not found' });
    if (review.status === 'FINALIZED') return res.status(400).json({ error: 'Cannot modify finalized review' });

    const result = await prisma.$transaction(async (tx) => {
      // Create ratings
      await tx.performanceRating.deleteMany({ where: { reviewId: review.id } });
      await tx.performanceRating.createMany({
        data: data.ratings.map((r) => ({
          reviewId: review.id,
          goalId: r.goalId,
          rating: r.rating,
          comment: r.comment,
        })),
      });

      // Calculate weighted score
      const goals = await tx.goal.findMany({ where: { employeeId: review.employeeId, cycleId: review.cycleId } });
      let totalWeightedScore = 0;
      let totalWeight = 0;

      for (const r of data.ratings) {
        const goal = goals.find((g) => g.id === r.goalId);
        if (goal) {
          totalWeightedScore += (r.rating * goal.weight);
          totalWeight += goal.weight;
        }
      }

      const overallScore = totalWeight > 0 ? totalWeightedScore / totalWeight : 0;

      const updated = await tx.performanceReview.update({
        where: { id: review.id },
        data: {
          overallScore,
          comments: data.comments,
          employeeFeedback: data.employeeFeedback,
          managerFeedback: data.managerFeedback,
          status: 'SUBMITTED',
        },
      });
      return updated;
    });

    await logAudit('PERFORMANCE_REVIEW_EVALUATED', userId, { reviewId: id });
    res.json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const approveReview = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user!.id;

    const review = await prisma.performanceReview.findUnique({ where: { id: parseInt(id, 10) } });
    if (!review) return res.status(404).json({ error: 'Review not found' });
    if (review.status === 'FINALIZED') return res.status(400).json({ error: 'Already finalized' });

    const updated = await prisma.performanceReview.update({
      where: { id: parseInt(id, 10) },
      data: { status: 'HEAD_OF_HR_REVIEW' },
    });

    await logAudit('PERFORMANCE_REVIEW_APPROVED', userId, { reviewId: id });
    res.json(updated);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const finalizeReview = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = (req as any).user!.id;

    const review = await prisma.performanceReview.findUnique({ where: { id: parseInt(id, 10) } });
    if (!review) return res.status(404).json({ error: 'Review not found' });
    if (review.status === 'FINALIZED') return res.status(400).json({ error: 'Already finalized' });

    const updated = await prisma.performanceReview.update({
      where: { id: parseInt(id, 10) },
      data: { status: 'FINALIZED' },
    });

    await logAudit('PERFORMANCE_REVIEW_FINALIZED', userId, { reviewId: id });
    const uEmp = await prisma.employee.findUnique({ where: { id: review.employeeId } });
    if (uEmp?.userId) {
      await notifyUser(
        uEmp.userId,
        'Performance Review Finalized',
        'Your performance review has been finalized.',
        'INFO',
        'PerformanceReview',
        String(id),
      );
    }
    res.json(updated);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

// ======================= EMPLOYEE SELF-SERVICE PERFORMANCE =======================

export const getMyPerformance = async (req: Request, res: Response) => {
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
          select: { id: true, firstName: true, lastName: true, employeeId: true },
        },
      },
    });

    if (!employee) {
      return res.status(404).json({ error: 'Employee record not found for authenticated user' });
    }

    // 1. Current active or latest cycle
    let currentCycle = await prisma.performanceCycle.findFirst({
      where: {
        status: { in: ['OPEN', 'IN_REVIEW'] },
      },
      orderBy: { startDate: 'desc' },
    });

    if (!currentCycle) {
      currentCycle = await prisma.performanceCycle.findFirst({
        orderBy: { startDate: 'desc' },
      });
    }

    // 2. Current review for employee in the current cycle
    let currentReview: any = null;
    if (currentCycle) {
      currentReview = await prisma.performanceReview.findFirst({
        where: {
          employeeId: employee.id,
          cycleId: currentCycle.id,
        },
        include: {
          cycle: true,
          reviewer: {
            select: { id: true, firstName: true, lastName: true, employeeId: true },
          },
          ratings: {
            include: {
              goal: true,
            },
          },
        },
      });
    }

    // Data isolation & confidentiality: mask tentative ratings & scores if review is not finalized
    let sanitizedCurrentReview = null;
    if (currentReview) {
      const isFinalized = currentReview.status === 'FINALIZED';
      sanitizedCurrentReview = {
        id: currentReview.id,
        cycleId: currentReview.cycleId,
        cycle: currentReview.cycle,
        employeeId: currentReview.employeeId,
        reviewerId: currentReview.reviewerId,
        reviewer: currentReview.reviewer,
        status: currentReview.status,
        employeeFeedback: currentReview.employeeFeedback,
        acknowledgedAt: currentReview.acknowledgedAt,
        createdAt: currentReview.createdAt,
        updatedAt: currentReview.updatedAt,
        // Only visible when finalized by HR
        overallScore: isFinalized ? currentReview.overallScore : null,
        managerFeedback: isFinalized ? currentReview.managerFeedback : null,
        ratings: isFinalized ? currentReview.ratings : [],
      };
    }

    // 3. Employee Goals for current cycle (or all active goals)
    const goals = await prisma.goal.findMany({
      where: {
        employeeId: employee.id,
        ...(currentCycle ? { cycleId: currentCycle.id } : {}),
      },
      include: {
        cycle: true,
        kpis: {
          include: {
            kpi: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // 4. Completed Performance Reviews (History)
    const completedReviews = await prisma.performanceReview.findMany({
      where: {
        employeeId: employee.id,
        status: 'FINALIZED',
      },
      include: {
        cycle: true,
        reviewer: {
          select: { id: true, firstName: true, lastName: true, employeeId: true },
        },
        ratings: {
          include: {
            goal: true,
          },
        },
      },
      orderBy: {
        cycle: { startDate: 'desc' },
      },
    });

    // 5. Officially Approved Promotions (Confidential unapproved ones hidden)
    const promotions = await prisma.promotionRequest.findMany({
      where: {
        employeeId: employee.id,
        status: 'APPROVED',
      },
      include: {
        currentPosition: true,
        proposedPosition: true,
      },
      orderBy: { effectiveDate: 'desc' },
    });

    // 6. PIP (Performance Improvement Plan) for the employee
    const pips = await prisma.improvementPlan.findMany({
      where: {
        employeeId: employee.id,
      },
      include: {
        items: {
          orderBy: { dueDate: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // 7. Development Plan (Verified skills and active training courses)
    const verifiedSkills = await prisma.employeeSkill.findMany({
      where: { employeeId: employee.id },
      orderBy: { acquiredAt: 'desc' },
    });

    const activeTrainings = await prisma.trainingAssignment.findMany({
      where: { employeeId: employee.id },
      include: {
        training: {
          include: {
            category: true,
            sessions: true,
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
      take: 5,
    });

    // All available performance cycles for filter selection
    const allCycles = await prisma.performanceCycle.findMany({
      orderBy: { startDate: 'desc' },
    });

    return res.json({
      success: true,
      data: {
        employee: {
          id: employee.id,
          employeeId: employee.employeeId,
          firstName: employee.firstName,
          lastName: employee.lastName,
          department: employee.department?.name,
          position: employee.position?.title,
          manager: employee.manager
            ? `${employee.manager.firstName} ${employee.manager.lastName}`
            : null,
        },
        currentCycle,
        currentReview: sanitizedCurrentReview,
        goals,
        completedReviews,
        promotions,
        pips,
        developmentPlan: {
          skills: verifiedSkills,
          trainings: activeTrainings,
        },
        allCycles,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getMyGoals = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });

    const employee = await getLinkedEmployeeForUser(authUser);

    if (!employee) {
      return res.status(404).json({ error: 'Employee record not found for authenticated user' });
    }

    const { cycleId } = req.query;
    const where: any = { employeeId: employee.id };
    if (cycleId) where.cycleId = parseInt(cycleId as string, 10);

    const goals = await prisma.goal.findMany({
      where,
      include: {
        cycle: true,
        kpis: {
          include: {
            kpi: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(goals);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const submitSelfAssessment = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });
    const userId = authUser.id;

    const employee = await getLinkedEmployeeForUser(authUser);

    if (!employee) {
      return res.status(404).json({ error: 'Employee record not found for authenticated user' });
    }

    const { cycleId, reviewId, employeeFeedback } = req.body;
    if (!employeeFeedback || typeof employeeFeedback !== 'string' || employeeFeedback.trim().length === 0) {
      return res.status(400).json({ error: 'Self-assessment narrative is required' });
    }

    let review: any = null;

    if (reviewId) {
      review = await prisma.performanceReview.findUnique({
        where: { id: parseInt(reviewId, 10) },
      });
      if (!review) return res.status(404).json({ error: 'Review not found' });
      if (review.employeeId !== employee.id) {
        return res.status(403).json({ error: 'Forbidden: Cannot update another employee review' });
      }
    } else if (cycleId) {
      const cId = parseInt(cycleId, 10);
      review = await prisma.performanceReview.findFirst({
        where: {
          cycleId: cId,
          employeeId: employee.id,
        },
      });
      if (!review) {
        review = await prisma.performanceReview.create({
          data: {
            cycleId: cId,
            employeeId: employee.id,
            reviewerId: employee.managerId || null,
            status: 'DRAFT',
            employeeFeedback: employeeFeedback.trim(),
          },
        });
        await logAudit('PERFORMANCE_SELF_ASSESSMENT_SUBMITTED', userId, { reviewId: review.id, cycleId: cId });
        return res.status(201).json({ success: true, data: review });
      }
    } else {
      return res.status(400).json({ error: 'Either reviewId or cycleId must be provided' });
    }

    if (review.status === 'FINALIZED') {
      return res.status(400).json({ error: 'Cannot update self-assessment on a finalized review' });
    }

    const updated = await prisma.performanceReview.update({
      where: { id: review.id },
      data: {
        employeeFeedback: employeeFeedback.trim(),
      },
    });

    await logAudit('PERFORMANCE_SELF_ASSESSMENT_SUBMITTED', userId, { reviewId: review.id });
    res.json({ success: true, data: updated });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};

export const acknowledgeReview = async (req: Request, res: Response) => {
  try {
    const authUser = (req as any).user;
    if (!authUser?.id) return res.status(401).json({ error: 'Unauthorized' });
    const userId = authUser.id;

    const employee = await getLinkedEmployeeForUser(authUser);

    if (!employee) {
      return res.status(404).json({ error: 'Employee record not found for authenticated user' });
    }

    const { id } = req.params;
    const reviewId = parseInt(id, 10);

    const review = await prisma.performanceReview.findUnique({
      where: { id: reviewId },
    });

    if (!review) return res.status(404).json({ error: 'Review not found' });
    if (review.employeeId !== employee.id) {
      return res.status(403).json({ error: 'Forbidden: Cannot access another employee review' });
    }

    if (review.status !== 'FINALIZED') {
      return res.status(400).json({ error: 'Only finalized reviews can be acknowledged' });
    }

    const updated = await prisma.performanceReview.update({
      where: { id: reviewId },
      data: {
        acknowledgedAt: new Date(),
      },
    });

    await logAudit('PERFORMANCE_REVIEW_ACKNOWLEDGED', userId, { reviewId });
    res.json({ success: true, data: updated });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
};
