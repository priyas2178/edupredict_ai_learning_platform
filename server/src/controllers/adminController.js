const bcrypt = require('bcryptjs');
const env = require('../config/env');
const {
  AcademicRecord,
  Attendance,
  AuditLog,
  ClassGroup,
  Department,
  Enrollment,
  FacultyAssignment,
  FacultyProfile,
  Prediction,
  Recommendation,
  Semester,
  StudentProfile,
  StudyPlan,
  Subject,
  SupportNote,
  Task,
  User,
} = require('../models');
const { AppError } = require('../utils/errors');
const { getFacultyScope } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');
const { getSettings, computeSubjectScore, classifySubjectScore } = require('../services/settingsService');

function parsePagination(query) {
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(100, Math.max(1, Number(query.limit || 20)));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

async function listStudents(req, res) {
  const { page, limit, skip } = parsePagination(req.query);
  const search = String(req.query.search || '').trim().toLowerCase();
  const classId = req.query.classId || '';
  const statusFilter = req.query.status || '';

  let allowedUserIds = null;
  if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    allowedUserIds = scope.studentIds;
    if (allowedUserIds.length === 0) {
      return res.json({ items: [], total: 0, page, limit });
    }
  }

  const profileQuery = {};
  if (classId) profileQuery.classId = classId;
  if (allowedUserIds) profileQuery.userId = { $in: allowedUserIds };

  const profiles = await StudentProfile.find(profileQuery)
    .populate('classId', 'name department academicYear')
    .populate('userId', 'name email role isActive lastLoginAt')
    .lean();

  const currentSem = await Semester.findOne({ isCurrent: true }).lean();
  const settings = await getSettings();

  const enriched = [];
  for (const p of profiles) {
    if (!p.userId) continue;
    const name = p.userId.name || '';
    const reg = p.registerNo || '';
    if (search && !name.toLowerCase().includes(search) && !reg.toLowerCase().includes(search) && !(p.userId.email || '').toLowerCase().includes(search)) {
      continue;
    }

    const [latestPred, attList, recList] = await Promise.all([
      Prediction.find({ studentId: p.userId._id }).sort({ predictedAt: -1 }).limit(10).lean(),
      Attendance.find({ studentId: p.userId._id, ...(currentSem ? { semesterId: currentSem._id } : {}) }).lean(),
      AcademicRecord.find({ studentId: p.userId._id, ...(currentSem ? { semesterId: currentSem._id } : {}) }).lean(),
    ]);

    const seenSubj = new Set();
    const latestPerSubj = [];
    for (const pr of latestPred) {
      const k = String(pr.subjectId);
      if (!seenSubj.has(k)) {
        seenSubj.add(k);
        latestPerSubj.push(pr);
      }
    }

    const avgPredicted = latestPerSubj.length
      ? Number((latestPerSubj.reduce((s, r) => s + r.predicted, 0) / latestPerSubj.length).toFixed(1))
      : null;

    const totalHeld = attList.reduce((s, a) => s + a.held, 0);
    const totalAtt = attList.reduce((s, a) => s + a.attended, 0);
    const attendancePct = totalHeld > 0 ? Number(((totalAtt / totalHeld) * 100).toFixed(1)) : null;

    const avgInternal = recList.filter((r) => typeof r.internal === 'number').length
      ? Number(
          (
            recList.reduce((s, r) => s + (typeof r.internal === 'number' ? r.internal : 0), 0) /
            recList.filter((r) => typeof r.internal === 'number').length
          ).toFixed(1)
        )
      : null;

    const needsSupport = latestPerSubj.some((r) => r.needsSupport) || (attendancePct !== null && attendancePct < (settings.attendanceThreshold ?? 75));
    const category = latestPerSubj.length
      ? latestPerSubj.some((r) => r.category === 'At Risk')
        ? 'At Risk'
        : avgPredicted >= (settings.excellentMin ?? 85)
        ? 'Excellent'
        : avgPredicted >= (settings.goodMin ?? 70)
        ? 'Good'
        : 'Average'
      : 'Pending';

    if (statusFilter === 'support' && !needsSupport) continue;
    if (statusFilter === 'active' && !p.userId.isActive) continue;
    if (statusFilter === 'inactive' && p.userId.isActive) continue;

    enriched.push({
      id: p.userId._id,
      name: p.userId.name,
      email: p.userId.email,
      isActive: p.userId.isActive,
      registerNo: p.registerNo,
      classId: p.classId?._id || p.classId,
      className: p.classId?.name || 'Unassigned',
      department: p.classId?.department || '',
      phone: p.phone,
      avgPredicted,
      avgInternal,
      attendancePct,
      category,
      needsSupport,
      supportReasons: [...new Set(latestPerSubj.flatMap((r) => r.supportReasons || []))],
    });
  }

  enriched.sort((a, b) => a.name.localeCompare(b.name));
  const total = enriched.length;
  const items = enriched.slice(skip, skip + limit);

  return res.json({ items, total, page, limit });
}

async function createStudent(req, res) {
  const { name, email, registerNo, classId, password, phone, entrancePercentage } = req.body;
  if (!name || !email || !registerNo || !classId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Name, email, register number, and class are required.');
  }
  const pw = password || 'Student@123';
  const passwordHash = await bcrypt.hash(pw, env.bcryptRounds);
  const user = await User.create({
    name: String(name).trim(),
    email: String(email).toLowerCase().trim(),
    passwordHash,
    role: 'student',
    isActive: true,
  });
  const profile = await StudentProfile.create({
    userId: user._id,
    registerNo: String(registerNo).toUpperCase().trim(),
    classId,
    phone: phone || '',
    entrancePercentage: typeof entrancePercentage === 'number' ? entrancePercentage : null,
  });

  // Auto-enroll into current semester subjects matching class semester if provided.
  const currentSem = await Semester.findOne({ isCurrent: true }).lean();
  if (currentSem) {
    const subjects = await Subject.find({ semesterNo: currentSem.number, isActive: true }).lean();
    if (subjects.length) {
      await Enrollment.insertMany(
        subjects.map((s) => ({ studentId: user._id, subjectId: s._id, semesterId: currentSem._id })),
        { ordered: false }
      ).catch(() => {});
    }
  }

  await logAudit({
    actorId: req.user._id,
    action: 'CREATE_STUDENT',
    entity: 'User',
    entityId: user._id,
    newValue: { email: user.email, registerNo: profile.registerNo },
  });

  return res.status(201).json({
    student: { id: user._id, name: user.name, email: user.email, isActive: user.isActive, profile },
  });
}

async function getStudentDetail(req, res) {
  const studentId = req.params.id;
  if (req.user.role === 'student' && String(req.user._id) !== String(studentId)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only view your own student profile.');
  }
  if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (!scope.studentIds.includes(String(studentId))) {
      throw new AppError(403, 'FORBIDDEN', 'You can only view students assigned to your classes and subjects.');
    }
  }

  const user = await User.findById(studentId).select('-passwordHash').lean();
  if (!user || user.role !== 'student') {
    throw new AppError(404, 'NOT_FOUND', 'Student not found.');
  }
  const profile = await StudentProfile.findOne({ userId: studentId })
    .populate('classId', 'name department academicYear')
    .lean();

  const currentSem = await Semester.findOne({ isCurrent: true }).lean();
  const settings = await getSettings();

  const [enrollments, records, attendances, predictions, recommendations, studyPlan, tasks, notes] =
    await Promise.all([
      Enrollment.find({ studentId, ...(currentSem ? { semesterId: currentSem._id } : {}) })
        .populate('subjectId', 'code name credits semesterNo')
        .lean(),
      AcademicRecord.find({ studentId }).populate('subjectId', 'code name credits semesterNo').populate('semesterId', 'number academicYear isCurrent').lean(),
      Attendance.find({ studentId }).populate('subjectId', 'code name').populate('semesterId', 'number academicYear isCurrent').lean(),
      Prediction.find({ studentId }).sort({ predictedAt: -1 }).lean(),
      Recommendation.find({ studentId }).populate('subjectId', 'code name').sort({ createdAt: -1 }).lean(),
      StudyPlan.findOne({ studentId }).sort({ weekStart: -1 }).lean(),
      Task.find({ studentId }).populate('subjectId', 'code name').sort({ date: 1 }).lean(),
      req.user.role === 'student'
        ? Promise.resolve([])
        : SupportNote.find({ studentId }).populate('authorId', 'name role').sort({ createdAt: -1 }).lean(),
    ]);

  const subjectCards = enrollments
    .filter((e) => e.subjectId)
    .map((e) => {
      const sid = String(e.subjectId._id);
      const rec = records.find((r) => String(r.subjectId?._id) === sid && (!currentSem || String(r.semesterId?._id) === String(currentSem._id)));
      const att = attendances.find((a) => String(a.subjectId?._id) === sid && (!currentSem || String(a.semesterId?._id) === String(currentSem._id)));
      const pred = predictions.find((p) => String(p.subjectId) === sid);
      const score = computeSubjectScore({ internal: rec?.internal, assignment: rec?.assignment, previous: rec?.previous }, settings);
      const { status, level } = classifySubjectScore(score, settings);
      return {
        subjectId: e.subjectId._id,
        code: e.subjectId.code,
        name: e.subjectId.name,
        credits: e.subjectId.credits,
        internal: rec?.internal ?? null,
        assignment: rec?.assignment ?? null,
        previous: rec?.previous ?? null,
        final: rec?.final ?? null,
        held: att?.held ?? 0,
        attended: att?.attended ?? 0,
        attendancePct: att && att.held > 0 ? Number(((att.attended / att.held) * 100).toFixed(1)) : null,
        score,
        status,
        level,
        prediction: pred || null,
      };
    });

  return res.json({
    student: { id: user._id, name: user.name, email: user.email, isActive: user.isActive, profile },
    currentSemester: currentSem,
    subjects: subjectCards,
    records,
    attendances,
    predictions,
    recommendations,
    studyPlan,
    tasks,
    notes, // Empty array for students per UC-11!
  });
}

async function updateStudent(req, res) {
  const studentId = req.params.id;
  const user = await User.findById(studentId);
  if (!user || user.role !== 'student') throw new AppError(404, 'NOT_FOUND', 'Student not found.');

  const oldVal = { name: user.name, email: user.email, isActive: user.isActive };
  const { name, email, registerNo, classId, phone, address, isActive, entrancePercentage } = req.body;
  if (name !== undefined) user.name = String(name).trim();
  if (email !== undefined) user.email = String(email).toLowerCase().trim();
  if (isActive !== undefined) user.isActive = Boolean(isActive);
  await user.save();

  const profileUpdate = {};
  if (registerNo !== undefined) profileUpdate.registerNo = String(registerNo).toUpperCase().trim();
  if (classId !== undefined) profileUpdate.classId = classId;
  if (phone !== undefined) profileUpdate.phone = phone;
  if (address !== undefined) profileUpdate.address = address;
  if (entrancePercentage !== undefined) profileUpdate.entrancePercentage = entrancePercentage;

  const profile = await StudentProfile.findOneAndUpdate(
    { userId: studentId },
    { $set: profileUpdate },
    { new: true }
  );

  await logAudit({
    actorId: req.user._id,
    action: 'UPDATE_STUDENT',
    entity: 'User',
    entityId: studentId,
    oldValue: oldVal,
    newValue: { name: user.name, email: user.email, isActive: user.isActive, ...profileUpdate },
  });

  return res.json({ student: { id: user._id, name: user.name, email: user.email, isActive: user.isActive, profile } });
}

async function deleteOrDeactivateStudent(req, res) {
  const studentId = req.params.id;
  const user = await User.findById(studentId);
  if (!user || user.role !== 'student') throw new AppError(404, 'NOT_FOUND', 'Student not found.');

  const hasHistory =
    (await AcademicRecord.countDocuments({ studentId })) > 0 ||
    (await Attendance.countDocuments({ studentId })) > 0 ||
    (await Prediction.countDocuments({ studentId })) > 0;

  if (req.query.permanent === 'true') {
    if (hasHistory) {
      // BR-8 / FR-ADM-08 / TC-29
      throw new AppError(
        409,
        'HAS_ACADEMIC_HISTORY',
        'Records with academic history cannot be permanently deleted. Deactivate this student account instead.'
      );
    }
    await StudentProfile.deleteOne({ userId: studentId });
    await User.deleteOne({ _id: studentId });
    await logAudit({ actorId: req.user._id, action: 'DELETE_STUDENT', entity: 'User', entityId: studentId });
    return res.status(200).json({ message: 'Student permanently deleted.', deactivated: false });
  }

  user.isActive = false;
  await user.save();
  await logAudit({
    actorId: req.user._id,
    action: 'DEACTIVATE_STUDENT',
    entity: 'User',
    entityId: studentId,
    oldValue: { isActive: true },
    newValue: { isActive: false },
  });

  return res.json({
    message: hasHistory
      ? 'Student has academic history and has been deactivated instead of permanently deleted.'
      : 'Student account deactivated.',
    deactivated: true,
    hasHistory,
  });
}

async function addSupportNote(req, res) {
  const studentId = req.params.id;
  const { note, suggestedTaskTitle, subjectId } = req.body;
  if (!note || !String(note).trim()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Support note text is required.');
  }
  if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (!scope.studentIds.includes(String(studentId))) {
      throw new AppError(403, 'FORBIDDEN', 'You can only add notes for assigned students.');
    }
    if (subjectId && !scope.subjectIds.includes(String(subjectId))) {
      throw new AppError(403, 'FORBIDDEN', 'You can only suggest tasks for your assigned subjects.');
    }
  }
  const created = await SupportNote.create({
    studentId,
    authorId: req.user._id,
    note: String(note).trim(),
    suggestedTaskTitle: suggestedTaskTitle ? String(suggestedTaskTitle).trim() : '',
  });

  if (suggestedTaskTitle && subjectId) {
    await Recommendation.create({
      studentId,
      subjectId,
      ruleId: 'FACULTY',
      title: String(suggestedTaskTitle).trim(),
      reason: `Suggested directly by faculty advisor ${req.user.name}.`,
      priority: 'High',
      estimatedMinutes: 35,
      level: 'Beginner',
      type: 'exercise',
      status: 'Active',
      suggestedByFacultyId: req.user._id,
    });
  }

  return res.status(201).json({ note: await created.populate('authorId', 'name role') });
}

// --- Faculty CRUD ---
async function listFaculty(_req, res) {
  const profiles = await FacultyProfile.find()
    .populate('userId', 'name email isActive lastLoginAt')
    .lean();
  const assignments = await FacultyAssignment.find()
    .populate('subjectId', 'code name')
    .populate('classId', 'name department academicYear')
    .populate('semesterId', 'number academicYear')
    .lean();
  const items = profiles
    .filter((p) => p.userId)
    .map((p) => ({
      id: p.userId._id,
      name: p.userId.name,
      email: p.userId.email,
      isActive: p.userId.isActive,
      employeeNo: p.employeeNo,
      department: p.department,
      assignments: assignments.filter((a) => String(a.facultyId) === String(p.userId._id)),
    }));
  return res.json({ items });
}

async function createFaculty(req, res) {
  const { name, email, employeeNo, department, password } = req.body;
  if (!name || !email || !employeeNo || !department) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Name, email, employee number, and department are required.');
  }
  const passwordHash = await bcrypt.hash(password || 'Faculty@123', env.bcryptRounds);
  const user = await User.create({
    name: String(name).trim(),
    email: String(email).toLowerCase().trim(),
    passwordHash,
    role: 'faculty',
    isActive: true,
  });
  const profile = await FacultyProfile.create({
    userId: user._id,
    employeeNo: String(employeeNo).toUpperCase().trim(),
    department: String(department).trim(),
  });
  await logAudit({
    actorId: req.user._id,
    action: 'CREATE_FACULTY',
    entity: 'User',
    entityId: user._id,
    newValue: { email: user.email, employeeNo: profile.employeeNo },
  });
  return res.status(201).json({ faculty: { id: user._id, name: user.name, email: user.email, isActive: true, employeeNo: profile.employeeNo, department: profile.department } });
}

async function updateFaculty(req, res) {
  const { id } = req.params;
  const user = await User.findById(id);
  if (!user || user.role !== 'faculty') throw new AppError(404, 'NOT_FOUND', 'Faculty account not found.');
  const { name, email, department, employeeNo, isActive } = req.body;
  if (name !== undefined) user.name = String(name).trim();
  if (email !== undefined) user.email = String(email).toLowerCase().trim();
  if (isActive !== undefined) user.isActive = Boolean(isActive);
  await user.save();
  const profileUpdate = {};
  if (department !== undefined) profileUpdate.department = department;
  if (employeeNo !== undefined) profileUpdate.employeeNo = String(employeeNo).toUpperCase();
  const profile = await FacultyProfile.findOneAndUpdate({ userId: id }, { $set: profileUpdate }, { new: true });
  return res.json({ faculty: { id: user._id, name: user.name, email: user.email, isActive: user.isActive, profile } });
}

async function deleteFaculty(req, res) {
  const { id } = req.params;
  const user = await User.findById(id);
  if (!user || user.role !== 'faculty') throw new AppError(404, 'NOT_FOUND', 'Faculty account not found.');
  user.isActive = false;
  await user.save();
  await logAudit({ actorId: req.user._id, action: 'DEACTIVATE_FACULTY', entity: 'User', entityId: id });
  return res.json({ message: 'Faculty account deactivated.', deactivated: true });
}

// --- Generic structure CRUD helpers ---
function makeCrud(Model, entityName) {
  return {
    list: async (_req, res) => {
      const items = await Model.find().sort({ createdAt: -1 }).lean();
      return res.json({ items });
    },
    create: async (req, res) => {
      if (entityName === 'Semester' && req.body.isCurrent) {
        await Semester.updateMany({}, { $set: { isCurrent: false } });
      }
      const item = await Model.create(req.body);
      await logAudit({ actorId: req.user._id, action: `CREATE_${entityName.toUpperCase()}`, entity: entityName, entityId: item._id, newValue: req.body });
      return res.status(201).json({ item });
    },
    update: async (req, res) => {
      if (entityName === 'Semester' && req.body.isCurrent) {
        await Semester.updateMany({ _id: { $ne: req.params.id } }, { $set: { isCurrent: false } });
      }
      const item = await Model.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true, runValidators: true });
      if (!item) throw new AppError(404, 'NOT_FOUND', `${entityName} not found.`);
      await logAudit({ actorId: req.user._id, action: `UPDATE_${entityName.toUpperCase()}`, entity: entityName, entityId: item._id, newValue: req.body });
      return res.json({ item });
    },
    remove: async (req, res) => {
      const item = await Model.findByIdAndUpdate(req.params.id, { $set: { isActive: false } }, { new: true });
      if (!item) throw new AppError(404, 'NOT_FOUND', `${entityName} not found.`);
      await logAudit({ actorId: req.user._id, action: `DEACTIVATE_${entityName.toUpperCase()}`, entity: entityName, entityId: item._id });
      return res.json({ message: `${entityName} deactivated.`, item });
    },
  };
}

const departmentCrud = makeCrud(Department, 'Department');
const classCrud = makeCrud(ClassGroup, 'Class');
const semesterCrud = makeCrud(Semester, 'Semester');
const subjectCrud = makeCrud(Subject, 'Subject');

// --- Assignments & Enrollments ---
async function listAssignments(_req, res) {
  const items = await FacultyAssignment.find()
    .populate('facultyId', 'name email')
    .populate('subjectId', 'code name credits semesterNo')
    .populate('classId', 'name department academicYear')
    .populate('semesterId', 'number academicYear isCurrent')
    .lean();
  return res.json({ items });
}

async function createAssignment(req, res) {
  const { facultyId, subjectId, classId, semesterId } = req.body;
  if (!facultyId || !subjectId || !classId || !semesterId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Faculty, subject, class, and semester are all required.');
  }
  const item = await FacultyAssignment.create({ facultyId, subjectId, classId, semesterId });
  await logAudit({ actorId: req.user._id, action: 'CREATE_ASSIGNMENT', entity: 'FacultyAssignment', entityId: item._id, newValue: req.body });
  return res.status(201).json({ item });
}

async function deleteAssignment(req, res) {
  const item = await FacultyAssignment.findByIdAndDelete(req.params.id);
  if (!item) throw new AppError(404, 'NOT_FOUND', 'Assignment not found.');
  await logAudit({ actorId: req.user._id, action: 'DELETE_ASSIGNMENT', entity: 'FacultyAssignment', entityId: req.params.id });
  return res.json({ message: 'Assignment removed.' });
}

async function bulkEnroll(req, res) {
  const { studentIds, subjectIds, semesterId } = req.body;
  if (!Array.isArray(studentIds) || !Array.isArray(subjectIds) || !semesterId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'studentIds, subjectIds, and semesterId are required.');
  }
  const docs = [];
  for (const studentId of studentIds) {
    for (const subjectId of subjectIds) {
      docs.push({ studentId, subjectId, semesterId });
    }
  }
  let created = 0;
  for (const d of docs) {
    const resUpsert = await Enrollment.updateOne(d, { $setOnInsert: d }, { upsert: true });
    if (resUpsert.upsertedCount) created += 1;
  }
  return res.status(201).json({ created, totalRequested: docs.length });
}

// --- Settings & Audit Logs ---
async function getGlobalSettings(_req, res) {
  const settings = await getSettings();
  return res.json({ settings });
}

async function updateGlobalSettings(req, res) {
  const oldVal = await getSettings();
  const updated = await require('../models').Setting.findOneAndUpdate(
    { key: 'global' },
    { $set: { ...req.body, updatedBy: req.user._id } },
    { upsert: true, new: true }
  );
  await logAudit({
    actorId: req.user._id,
    action: 'UPDATE_SETTINGS',
    entity: 'Setting',
    entityId: updated._id,
    oldValue: oldVal,
    newValue: req.body,
  });
  return res.json({ settings: updated });
}

async function listAuditLogs(req, res) {
  const { page, limit, skip } = parsePagination(req.query);
  const query = {};
  if (req.query.actorId) query.actorId = req.query.actorId;
  if (req.query.entity) query.entity = req.query.entity;
  if (req.query.from || req.query.to) {
    query.createdAt = {};
    if (req.query.from) query.createdAt.$gte = new Date(req.query.from);
    if (req.query.to) query.createdAt.$lte = new Date(`${req.query.to}T23:59:59Z`);
  }

  const [items, total] = await Promise.all([
    AuditLog.find(query).populate('actorId', 'name email role').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLog.countDocuments(query),
  ]);
  return res.json({ items, total, page, limit });
}

module.exports = {
  listStudents,
  createStudent,
  getStudentDetail,
  updateStudent,
  deleteOrDeactivateStudent,
  addSupportNote,
  listFaculty,
  createFaculty,
  updateFaculty,
  deleteFaculty,
  departmentCrud,
  classCrud,
  semesterCrud,
  subjectCrud,
  listAssignments,
  createAssignment,
  deleteAssignment,
  bulkEnroll,
  getGlobalSettings,
  updateGlobalSettings,
  listAuditLogs,
};
