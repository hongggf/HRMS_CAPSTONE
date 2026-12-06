import { Router } from 'express';
import { requireAuth, requirePermission } from '../middlewares/auth';
import { prisma } from '../config/db';
import multer from 'multer';
import {
  createEmployee,
  getEmployees,
  getEmployeeById,
  getMyEmployeeProfile,
  getEmployeeDashboardSummary,
  provisionAccount,
  uploadDocument,
  getEmployeeDocument,
  getMyDocument,
  completeOnboarding,
  activateEmployee,
  updateEmployeePosition,
  getGeneratedEmployeeId,
  getMyAttendanceHistory,
  getMyTimesheets,
  getMyShifts,
  getMyLeaveRequests,
  getMyLeaveBalances,
  cancelMyLeaveRequest,
  getMyOvertimeRequests,
  cancelMyOvertimeRequest,
  updateMyProfile,
} from '../controllers/employeeController';
import { getMyPayslips } from '../controllers/payrollController';
import { getMyLearning, submitEmployeeEvaluation } from '../controllers/lndController';
import {
  getMyPerformance,
  getMyGoals,
  submitSelfAssessment,
  acknowledgeReview,
} from '../controllers/performanceController';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.use(requireAuth);

// Helper middlewares for self vs HR access
const allowEmployeeReadOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (user.permissions.includes('EMPLOYEE_READ')) return next();

  const targetId = parseInt(req.params.id);
  const linkedEmp = await prisma.employee.findUnique({ where: { userId: user.id } });
  if (!linkedEmp || linkedEmp.id !== targetId) {
    return res.status(403).json({ error: 'Forbidden: You cannot access another employee profile' });
  }
  next();
};

const allowDocumentUploadOrSelf = async (req: any, res: any, next: any) => {
  const user = req.user;
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (user.permissions.includes('DOCUMENT_UPLOAD')) return next();

  const targetId = parseInt(req.params.id);
  const linkedEmp = await prisma.employee.findUnique({ where: { userId: user.id } });
  if (!linkedEmp || linkedEmp.id !== targetId) {
    return res.status(403).json({ error: 'Forbidden: You can only upload documents for yourself' });
  }

  // Enforce permitted employee document types
  const allowedTypes = [
    'ID_CARD',
    'PASSPORT',
    'CERTIFICATE',
    'RESUME',
    'TAX_CARD',
    'TAX_DOCUMENT',
    'CONTRACT',
    'DEGREE',
    'OTHER',
  ];
  if (req.body.documentType && !allowedTypes.includes(req.body.documentType)) {
    return res.status(400).json({ error: `Invalid document type. Allowed types: ${allowedTypes.join(', ')}` });
  }

  next();
};

// Self-service endpoints for authenticated employee (identity resolved strictly from token)
router.get('/me', getMyEmployeeProfile);
router.get('/me/dashboard', getEmployeeDashboardSummary);
router.get('/me/payslips', getMyPayslips);
router.get('/me/learning', getMyLearning);
router.post('/me/trainings/:id/evaluation', submitEmployeeEvaluation);
router.get('/me/performance', getMyPerformance);
router.get('/me/goals', getMyGoals);
router.post('/me/self-assessments', submitSelfAssessment);
router.post('/me/reviews/:id/acknowledge', acknowledgeReview);
router.get('/me/attendance', getMyAttendanceHistory);
router.get('/me/timesheets', getMyTimesheets);
router.get('/me/shifts', getMyShifts);
router.get('/me/leaves', getMyLeaveRequests);
router.get('/me/leaves/balances', getMyLeaveBalances);
router.post('/me/leaves/:id/cancel', cancelMyLeaveRequest);
router.get('/me/overtime', getMyOvertimeRequests);
router.post('/me/overtime/:id/cancel', cancelMyOvertimeRequest);
router.get('/me/documents/:docId', getMyDocument);
router.put('/me/profile', updateMyProfile);

router.post('/', requirePermission(['EMPLOYEE_CREATE']), createEmployee);
router.get('/', requirePermission(['EMPLOYEE_READ']), getEmployees);
router.get('/generate-id', requirePermission(['EMPLOYEE_READ']), getGeneratedEmployeeId);

// Account Provisioning & Invitation
router.post('/:id/invite', requirePermission(['EMPLOYEE_ACTIVATE']), provisionAccount);
router.post('/:id/provision-account', requirePermission(['EMPLOYEE_ACTIVATE']), provisionAccount);

router.get('/:id', allowEmployeeReadOrSelf, getEmployeeById);

router.get('/:id/documents/:docId', allowEmployeeReadOrSelf, getEmployeeDocument);
router.post('/:id/documents', upload.single('file'), allowDocumentUploadOrSelf, uploadDocument);

router.post('/:id/onboarding/complete', requirePermission(['EMPLOYEE_UPDATE']), completeOnboarding);
router.post('/:id/activate', requirePermission(['EMPLOYEE_ACTIVATE']), activateEmployee);
router.put('/:id/position', requirePermission(['EMPLOYEE_UPDATE']), updateEmployeePosition);

export default router;
