const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const { asyncHandler, sendError } = require('../utils/errors');
const { requireAuth, requireRole, validate } = require('../middleware/auth');
const schemas = require('../validators/schemas');
const authCtrl = require('../controllers/authController');
const adminCtrl = require('../controllers/adminController');
const academicCtrl = require('../controllers/academicController');
const featCtrl = require('../controllers/featureController');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.isTest ? 20 : 12,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) =>
    sendError(res, 429, 'TOO_MANY_REQUESTS', 'Too many attempts. Please wait a few minutes and try again.'),
});

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.originalname.toLowerCase().endsWith('.csv') ||
      ['text/csv', 'application/vnd.ms-excel', 'text/plain'].includes(file.mimetype);
    if (!ok) return cb(new Error('Only CSV files are allowed.'));
    return cb(null, true);
  },
});

const photoStorage = multer.diskStorage({
  destination: path.resolve(__dirname, '../uploads'),
  filename: (_req, file, cb) => {
    const ext = file.mimetype === 'image/png' ? '.png' : '.jpg';
    cb(null, `avatar-${crypto.randomBytes(12).toString('hex')}${ext}`);
  },
});

const photoUpload = multer({
  storage: photoStorage,
  limits: { fileSize: 2 * 1024 * 1024 }, // FR-PRO-03: max 2 MB
  fileFilter: (_req, file, cb) => {
    const ok = ['image/jpeg', 'image/jpg', 'image/png'].includes(file.mimetype);
    if (!ok) return cb(new Error('Only JPG or PNG photos are allowed.'));
    return cb(null, true);
  },
});

function handleMulter(uploadMw) {
  return (req, res, next) => {
    uploadMw(req, res, (err) => {
      if (!err) return next();
      if (err.code === 'LIMIT_FILE_SIZE') {
        return sendError(res, 413, 'FILE_TOO_LARGE', 'Uploaded file exceeds the allowed size limit.');
      }
      return sendError(res, 400, 'INVALID_FILE', err.message || 'Invalid uploaded file.');
    });
  };
}

// Health
router.get('/health', (_req, res) => res.json({ status: 'ok', service: 'spprs-api' }));

// Public metadata for registration form
router.get('/public/classes', asyncHandler(authCtrl.listPublicClasses));

// Auth (SRS §4.1, §9.2)
router.post('/auth/register', validate(schemas.registerSchema), asyncHandler(authCtrl.register));
router.post('/auth/login', authLimiter, validate(schemas.loginSchema), asyncHandler(authCtrl.login));
router.post('/auth/refresh', asyncHandler(authCtrl.refresh));
router.post('/auth/logout', asyncHandler(authCtrl.logout));
router.post(
  '/auth/forgot-password',
  authLimiter,
  validate(schemas.forgotPasswordSchema),
  asyncHandler(authCtrl.forgotPassword)
);
router.post('/auth/reset-password', authLimiter, validate(schemas.resetPasswordSchema), asyncHandler(authCtrl.resetPassword));

// Own Profile
router.get('/users/me', requireAuth, asyncHandler(authCtrl.getMe));
router.patch('/users/me', requireAuth, validate(schemas.updateMeSchema), asyncHandler(authCtrl.updateMe));
router.post(
  '/users/me/photo',
  requireAuth,
  handleMulter(photoUpload.single('photo')),
  asyncHandler(authCtrl.uploadPhoto)
);
router.post(
  '/users/me/change-password',
  requireAuth,
  validate(schemas.changePasswordSchema),
  asyncHandler(authCtrl.changePassword)
);

// Students
router.get('/students', requireAuth, requireRole('admin', 'faculty'), asyncHandler(adminCtrl.listStudents));
router.post('/students', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.createStudent));
router.get('/students/:id', requireAuth, asyncHandler(adminCtrl.getStudentDetail));
router.patch('/students/:id', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.updateStudent));
router.delete('/students/:id', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.deleteOrDeactivateStudent));
router.post('/students/:id/notes', requireAuth, requireRole('admin', 'faculty'), asyncHandler(adminCtrl.addSupportNote));

// Faculty
router.get('/faculty', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.listFaculty));
router.post('/faculty', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.createFaculty));
router.patch('/faculty/:id', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.updateFaculty));
router.delete('/faculty/:id', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.deleteFaculty));

// Academic Structure
for (const [route, crud] of [
  ['/departments', adminCtrl.departmentCrud],
  ['/classes', adminCtrl.classCrud],
  ['/semesters', adminCtrl.semesterCrud],
  ['/subjects', adminCtrl.subjectCrud],
]) {
  router.get(route, requireAuth, asyncHandler(crud.list));
  router.post(route, requireAuth, requireRole('admin'), asyncHandler(crud.create));
  router.patch(`${route}/:id`, requireAuth, requireRole('admin'), asyncHandler(crud.update));
  router.delete(`${route}/:id`, requireAuth, requireRole('admin'), asyncHandler(crud.remove));
}

// Assignments & Enrollments
router.get('/assignments', requireAuth, requireRole('admin', 'faculty'), asyncHandler(adminCtrl.listAssignments));
router.post('/assignments', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.createAssignment));
router.delete('/assignments/:id', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.deleteAssignment));
router.post('/enrollments/bulk', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.bulkEnroll));

// Settings & Audit Log
router.get('/settings', requireAuth, asyncHandler(adminCtrl.getGlobalSettings));
router.patch('/settings', requireAuth, requireRole('admin'), validate(schemas.settingsSchema), asyncHandler(adminCtrl.updateGlobalSettings));
router.get('/audit-logs', requireAuth, requireRole('admin'), asyncHandler(adminCtrl.listAuditLogs));

// Academic Records, CSV Import, Attendance, Study Logs
router.get('/records', requireAuth, asyncHandler(academicCtrl.getRecords));
router.put(
  '/records',
  requireAuth,
  requireRole('faculty', 'admin'),
  validate(schemas.recordUpsertSchema),
  asyncHandler(academicCtrl.upsertRecords)
);
router.post(
  '/records/import',
  requireAuth,
  requireRole('faculty', 'admin'),
  handleMulter(csvUpload.single('file')),
  asyncHandler(academicCtrl.importRecordsCsv)
);

router.get('/attendance', requireAuth, asyncHandler(academicCtrl.getAttendance));
router.put(
  '/attendance',
  requireAuth,
  requireRole('faculty', 'admin'),
  validate(schemas.attendanceUpsertSchema),
  asyncHandler(academicCtrl.upsertAttendance)
);

router.get('/study-logs', requireAuth, asyncHandler(academicCtrl.getStudyLogs));
router.post(
  '/study-logs',
  requireAuth,
  requireRole('student'),
  validate(schemas.studyLogSchema),
  asyncHandler(academicCtrl.createStudyLog)
);

// Predictions
router.get('/predictions', requireAuth, asyncHandler(featCtrl.getPredictions));
router.post('/predictions/run', requireAuth, asyncHandler(featCtrl.runPrediction));
router.post('/predictions/what-if', requireAuth, asyncHandler(featCtrl.runWhatIf));

// Recommendations, Study Plans & Tasks
router.get('/recommendations', requireAuth, asyncHandler(featCtrl.getRecommendations));
router.get('/study-plans', requireAuth, asyncHandler(featCtrl.getStudyPlans));
router.post('/study-plans/regenerate', requireAuth, asyncHandler(featCtrl.regenerateStudyPlan));
router.patch('/tasks/:id', requireAuth, validate(schemas.taskStatusSchema), asyncHandler(featCtrl.updateTaskStatus));

// Learning Resources
router.get('/resources', requireAuth, asyncHandler(featCtrl.listResources));
router.post(
  '/resources',
  requireAuth,
  requireRole('faculty', 'admin'),
  validate(schemas.resourceCreateSchema),
  asyncHandler(featCtrl.createResource)
);
router.patch('/resources/:id', requireAuth, asyncHandler(featCtrl.updateResource));

// Notifications & Achievements
router.get('/notifications', requireAuth, asyncHandler(featCtrl.listNotifications));
router.patch('/notifications/:id', requireAuth, asyncHandler(featCtrl.markNotificationRead));
router.get('/achievements', requireAuth, asyncHandler(featCtrl.listAchievements));

// Analytics & Reports
router.get('/analytics', requireAuth, requireRole('faculty', 'admin'), asyncHandler(featCtrl.getAnalytics));
router.get('/reports/students/:id', requireAuth, asyncHandler(featCtrl.downloadStudentReport));
router.get('/reports/summary.csv', requireAuth, requireRole('admin', 'faculty'), asyncHandler(featCtrl.exportSummaryCsv));

// ML Model Management (Admin)
router.get('/models', requireAuth, requireRole('admin'), asyncHandler(featCtrl.listModels));
router.post(
  '/models',
  requireAuth,
  requireRole('admin'),
  handleMulter(csvUpload.single('file')),
  asyncHandler(featCtrl.triggerTrainModel)
);
router.post('/models/:version/activate', requireAuth, requireRole('admin'), asyncHandler(featCtrl.activateModelVersion));

module.exports = router;
