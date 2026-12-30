const { User, StudentProfile, FacultyAssignment, Enrollment } = require('../models');
const { verifyAccessToken } = require('../utils/tokens');
const { sendError } = require('../utils/errors');

async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Authentication token required.');
    }

    const payload = verifyAccessToken(token);
    const user = await User.findById(payload.sub).select('-passwordHash');
    if (!user || !user.isActive) {
      return sendError(res, 401, 'ACCOUNT_INACTIVE', 'Account is inactive or no longer exists.');
    }

    req.user = user;
    return next();
  } catch (err) {
    return sendError(res, 401, 'INVALID_TOKEN', 'Access token is invalid or expired.');
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return sendError(res, 401, 'UNAUTHORIZED', 'Authentication required.');
    }
    if (!roles.includes(req.user.role)) {
      return sendError(res, 403, 'FORBIDDEN', 'You do not have permission to perform this action.');
    }
    return next();
  };
}

function validate(schema, source = 'body') {
  return (req, res, next) => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }));
      return sendError(res, 400, 'VALIDATION_ERROR', 'Some fields are invalid.', details);
    }
    req[source] = parsed.data;
    return next();
  };
}

async function getFacultyScope(facultyId) {
  const assignments = await FacultyAssignment.find({ facultyId }).lean();
  const subjectIds = [...new Set(assignments.map((a) => String(a.subjectId)))];
  const classIds = [...new Set(assignments.map((a) => String(a.classId)))];
  const semesterIds = [...new Set(assignments.map((a) => String(a.semesterId)))];

  if (assignments.length === 0) {
    return { assignments, studentIds: [], subjectIds: [], classIds: [], semesterIds: [] };
  }

  const profiles = await StudentProfile.find({ classId: { $in: classIds } }).select('userId classId').lean();
  const classByStudent = new Map(profiles.map((p) => [String(p.userId), String(p.classId)]));
  const candidateStudentIds = profiles.map((p) => p.userId);

  const enrollments = await Enrollment.find({
    studentId: { $in: candidateStudentIds },
    subjectId: { $in: subjectIds },
    semesterId: { $in: semesterIds },
  }).lean();

  const allowedStudentSet = new Set();
  for (const enr of enrollments) {
    const studentClassId = classByStudent.get(String(enr.studentId));
    const matches = assignments.some(
      (a) =>
        String(a.subjectId) === String(enr.subjectId) &&
        String(a.semesterId) === String(enr.semesterId) &&
        String(a.classId) === studentClassId
    );
    if (matches) allowedStudentSet.add(String(enr.studentId));
  }

  return {
    assignments,
    studentIds: [...allowedStudentSet],
    subjectIds,
    classIds,
    semesterIds,
  };
}

async function canFacultyAccessSubjectClass(facultyId, { studentId, subjectId, semesterId }) {
  const profile = await StudentProfile.findOne({ userId: studentId }).lean();
  if (!profile) return false;
  const query = {
    facultyId,
    classId: profile.classId,
  };
  if (subjectId) query.subjectId = subjectId;
  if (semesterId) query.semesterId = semesterId;
  const assignment = await FacultyAssignment.findOne(query).lean();
  return Boolean(assignment);
}

function errorHandler(err, req, res, _next) {
  if (err && err.name === 'AppError') {
    return sendError(res, err.status, err.code, err.message, err.details);
  }
  if (err && typeof err.message === 'string' && err.message.includes('not allowed by CORS')) {
    return sendError(res, 403, 'CORS_BLOCKED', err.message);
  }
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return sendError(res, 413, 'FILE_TOO_LARGE', 'Uploaded file exceeds the maximum allowed size.');
  }
  if (err && err.code === 11000) {
    const fields = Object.keys(err.keyPattern || {});
    return sendError(
      res,
      409,
      'DUPLICATE_RECORD',
      `A record with the same ${fields.join(', ') || 'value'} already exists.`,
      fields.map((f) => ({ field: f, message: 'Already in use.' }))
    );
  }
  if (err && err.name === 'CastError') {
    return sendError(res, 400, 'INVALID_ID', `Invalid identifier for field '${err.path}'.`);
  }
  console.error('[ServerError]', err?.message || err);
  return sendError(res, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred.');
}

function stripUnsafeKeys(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripUnsafeKeys);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('$') || k.includes('.') || k === '__proto__' || k === 'constructor' || k === 'prototype') {
      continue;
    }
    out[k] = typeof v === 'string' ? v.replace(/\0/g, '') : stripUnsafeKeys(v);
  }
  return out;
}

function sanitizeRequest(req, _res, next) {
  if (req.body && typeof req.body === 'object') req.body = stripUnsafeKeys(req.body);
  if (req.query && typeof req.query === 'object') req.query = stripUnsafeKeys(req.query);
  if (req.params && typeof req.params === 'object') req.params = stripUnsafeKeys(req.params);
  next();
}

module.exports = {
  requireAuth,
  requireRole,
  validate,
  getFacultyScope,
  canFacultyAccessSubjectClass,
  errorHandler,
  sanitizeRequest,
};
