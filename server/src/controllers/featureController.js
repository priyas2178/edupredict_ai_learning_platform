const {
  AcademicRecord,
  Achievement,
  Attendance,
  ClassGroup,
  Enrollment,
  Notification,
  Prediction,
  Recommendation,
  Resource,
  Semester,
  StudentProfile,
  StudyPlan,
  Subject,
  Task,
  User,
} = require('../models');
const { AppError } = require('../utils/errors');
const { getFacultyScope } = require('../middleware/auth');
const mlClient = require('../services/mlClient');
const {
  computeOverallPrediction,
  runPredictionForSubject,
  runPredictionsForStudent,
  simulateWhatIf,
} = require('../services/predictionService');
const {
  regenerateRecommendationsForStudent,
  scheduleSpacedRevisions,
  evaluateAchievements,
} = require('../services/recommendationService');
const { getSettings, computeSubjectScore, classifySubjectScore } = require('../services/settingsService');
const { generateStudentReportPDF } = require('../services/pdfService');
const { logAudit } = require('../services/auditService');

function resolveTargetStudentId(req) {
  if (req.user.role === 'student') {
    if (req.query.studentId && String(req.query.studentId) !== String(req.user._id)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only access your own records.');
    }
    return req.user._id;
  }
  return req.query.studentId || req.body?.studentId || null;
}

async function assertFacultyOwnsStudent(req, studentId) {
  if (req.user.role === 'faculty' && studentId) {
    const scope = await getFacultyScope(req.user._id);
    if (!scope.studentIds.includes(String(studentId))) {
      throw new AppError(403, 'FORBIDDEN', 'Student is not assigned to you.');
    }
  }
}

// --- Predictions ---
async function getPredictions(req, res) {
  const studentId = resolveTargetStudentId(req);
  if (!studentId) {
    // Admin / Faculty overview
    const filter = {};
    if (req.user.role === 'faculty') {
      const scope = await getFacultyScope(req.user._id);
      filter.studentId = { $in: scope.studentIds };
    }
    const items = await Prediction.find(filter)
      .populate('subjectId', 'code name credits')
      .populate('studentId', 'name email')
      .sort({ predictedAt: -1 })
      .limit(100)
      .lean();
    return res.json({ items });
  }

  if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (!scope.studentIds.includes(String(studentId))) {
      throw new AppError(403, 'FORBIDDEN', 'Student is not assigned to you.');
    }
  }

  const history = await Prediction.find({ studentId })
    .populate('subjectId', 'code name credits')
    .sort({ predictedAt: -1 })
    .lean();

  const latestBySubject = [];
  const seen = new Set();
  for (const p of history) {
    const k = String(p.subjectId?._id || p.subjectId);
    if (!seen.has(k)) {
      seen.add(k);
      latestBySubject.push(p);
    }
  }

  const overall = await computeOverallPrediction(studentId);
  const mlHealth = await mlClient.getHealth();

  return res.json({ latest: latestBySubject, history: history.slice(0, 40), overall, mlHealth });
}

async function runPrediction(req, res) {
  const studentId = resolveTargetStudentId(req) || req.user._id;
  if (req.user.role === 'student' && String(studentId) !== String(req.user._id)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only run predictions for yourself.');
  }
  if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (!scope.studentIds.includes(String(studentId))) {
      throw new AppError(403, 'FORBIDDEN', 'Student is not assigned to you.');
    }
  }

  const { subjectId, semesterId } = req.body || {};
  if (subjectId) {
    const result = await runPredictionForSubject(studentId, subjectId, semesterId || null);
    await regenerateRecommendationsForStudent(studentId, semesterId || null).catch(() => null);
    const overall = await computeOverallPrediction(studentId, semesterId || null);
    if (result.status === 'service_unavailable') {
      return res.status(503).json({
        error: { code: 'ML_SERVICE_UNAVAILABLE', message: result.message },
        result,
        overall,
      });
    }
    return res.json({ result, overall });
  }

  const output = await runPredictionsForStudent(studentId, semesterId || null);
  return res.json(output);
}

async function runWhatIf(req, res) {
  const studentId = resolveTargetStudentId(req) || req.user._id;
  await assertFacultyOwnsStudent(req, studentId);
  const { subjectId, study_hours_per_day, attendance_percentage, internal_marks, assignment_score } = req.body;
  if (!subjectId) {
    throw new AppError(400, 'VALIDATION_ERROR', 'subjectId is required for what-if simulation.');
  }
  try {
    const result = await simulateWhatIf(studentId, subjectId, {
      study_hours_per_day,
      attendance_percentage,
      internal_marks,
      assignment_score,
    });
    if (!result.ok) {
      throw new AppError(400, 'MISSING_INPUTS', `Missing required inputs: ${result.missing.join(', ')}`);
    }
    return res.json(result);
  } catch (err) {
    if (err.name === 'AppError') throw err;
    throw new AppError(503, 'ML_SERVICE_UNAVAILABLE', 'Prediction service is unavailable for simulation right now.');
  }
}

// --- Recommendations, Study Plans, Tasks ---
async function getRecommendations(req, res) {
  const studentId = resolveTargetStudentId(req) || req.user._id;
  await assertFacultyOwnsStudent(req, studentId);
  const status = req.query.status || '';
  const query = { studentId };
  if (status) query.status = status;

  const items = await Recommendation.find(query)
    .populate('subjectId', 'code name credits')
    .populate('resourceId', 'title url type level minutes reportedBroken')
    .sort({ createdAt: -1 })
    .lean();

  const order = { High: 0, Medium: 1, Low: 2 };
  items.sort((a, b) => (order[a.priority] ?? 3) - (order[b.priority] ?? 3));

  return res.json({ items });
}

async function getStudyPlans(req, res) {
  const studentId = resolveTargetStudentId(req) || req.user._id;
  await assertFacultyOwnsStudent(req, studentId);
  const plans = await StudyPlan.find({ studentId }).sort({ weekStart: -1 }).limit(4).lean();
  const activePlan = plans[0] || null;
  const tasks = activePlan
    ? await Task.find({ studyPlanId: activePlan._id })
        .populate('subjectId', 'code name')
        .populate({
          path: 'recommendationId',
          populate: { path: 'resourceId', select: 'title url type level reportedBroken' },
        })
        .sort({ date: 1, priority: 1 })
        .lean()
    : [];

  return res.json({ activePlan, plans, tasks });
}

async function regenerateStudyPlan(req, res) {
  const studentId = req.user.role === 'student' ? req.user._id : req.body.studentId || req.user._id;
  await assertFacultyOwnsStudent(req, studentId);
  const output = await regenerateRecommendationsForStudent(studentId);
  return res.json(output);
}

async function updateTaskStatus(req, res) {
  const task = await Task.findById(req.params.id);
  if (!task) throw new AppError(404, 'NOT_FOUND', 'Task not found.');
  if (req.user.role === 'student' && String(task.studentId) !== String(req.user._id)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only update your own study tasks.');
  }
  await assertFacultyOwnsStudent(req, task.studentId);

  task.status = req.body.status;
  await task.save();

  if (task.status === 'Completed') {
    if (task.recommendationId) {
      await Recommendation.updateOne(
        { _id: task.recommendationId },
        { $set: { status: 'Completed' } }
      );
    }
    if (!task.isRevision) {
      await scheduleSpacedRevisions(task).catch(() => null);
    }
  }

  // Update completion % on plan
  const allTasks = await Task.find({ studyPlanId: task.studyPlanId }).lean();
  const completedCount = allTasks.filter((t) => t.status === 'Completed').length;
  const completion = allTasks.length ? Math.round((completedCount / allTasks.length) * 100) : 0;
  await StudyPlan.updateOne({ _id: task.studyPlanId }, { $set: { completion } });

  await evaluateAchievements(task.studentId).catch(() => null);

  return res.json({ task, completion });
}

// --- Resources ---
async function listResources(req, res) {
  const query = { isActive: true };
  if (req.query.subjectId) query.subjectId = req.query.subjectId;
  if (req.query.level) query.level = req.query.level;
  const items = await Resource.find(query)
    .populate('subjectId', 'code name')
    .populate('addedBy', 'name role')
    .sort({ createdAt: -1 })
    .lean();
  return res.json({ items });
}

async function createResource(req, res) {
  if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (!scope.subjectIds.includes(String(req.body.subjectId))) {
      throw new AppError(403, 'FORBIDDEN', 'You can only add resources for your assigned subjects.');
    }
  }
  const item = await Resource.create({ ...req.body, addedBy: req.user._id });
  return res.status(201).json({ item: await item.populate('subjectId', 'code name') });
}

async function updateResource(req, res) {
  const resource = await Resource.findById(req.params.id);
  if (!resource) throw new AppError(404, 'NOT_FOUND', 'Resource not found.');
  // Students may only flag broken links (UC-10); faculty/admin may edit fields.
  if (req.user.role === 'student') {
    if (req.body.reportedBroken !== undefined) {
      resource.reportedBroken = Boolean(req.body.reportedBroken);
      await resource.save();
      return res.json({ item: resource });
    }
    throw new AppError(403, 'FORBIDDEN', 'Students can only report broken resource links.');
  }
  if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (!scope.subjectIds.includes(String(resource.subjectId))) {
      throw new AppError(403, 'FORBIDDEN', 'You can only edit resources for your assigned subjects.');
    }
  }
  const allowedFields = ['topic', 'level', 'type', 'title', 'url', 'minutes', 'reportedBroken', 'isActive'];
  for (const key of allowedFields) {
    if (req.body[key] !== undefined) {
      if (key === 'url' && req.body.url !== '' && !/^https?:\/\/.+/i.test(String(req.body.url).trim())) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Provide a valid http(s) URL or leave empty.');
      }
      resource[key] = req.body[key];
    }
  }
  await resource.save();
  return res.json({ item: resource });
}

// --- Notifications & Achievements ---
async function listNotifications(req, res) {
  const items = await Notification.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(60).lean();
  const unreadCount = items.filter((n) => !n.readAt).length;
  return res.json({ items, unreadCount });
}

async function markNotificationRead(req, res) {
  if (req.params.id === 'all') {
    await Notification.updateMany({ userId: req.user._id, readAt: null }, { $set: { readAt: new Date() } });
    return res.json({ message: 'All notifications marked as read.' });
  }
  const doc = await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user._id },
    { $set: { readAt: new Date() } },
    { new: true }
  );
  if (!doc) throw new AppError(404, 'NOT_FOUND', 'Notification not found.');
  return res.json({ item: doc });
}

async function listAchievements(req, res) {
  const studentId = resolveTargetStudentId(req) || req.user._id;
  await assertFacultyOwnsStudent(req, studentId);
  await evaluateAchievements(studentId).catch(() => null);
  const items = await Achievement.find({ studentId }).sort({ earnedAt: -1 }).lean();
  return res.json({ items });
}

// --- Analytics & Dashboards ---
async function getAnalytics(req, res) {
  const settings = await getSettings();
  const semesterId = req.query.semesterId || (await Semester.findOne({ isCurrent: true }).lean())?._id;
  const classId = req.query.classId || null;
  const subjectId = req.query.subjectId || null;

  let studentIds = null;
  let subjectFilter = null;
  if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    studentIds = scope.studentIds;
    subjectFilter = scope.subjectIds;
  }

  if (classId) {
    const profiles = await StudentProfile.find({ classId }).select('userId').lean();
    const classStudents = profiles.map((p) => String(p.userId));
    studentIds = studentIds ? studentIds.filter((id) => classStudents.includes(id)) : classStudents;
  }

  const studentQuery = { role: 'student', isActive: true };
  if (studentIds) studentQuery._id = { $in: studentIds };
  const students = await User.find(studentQuery).select('_id name').lean();
  const sIds = students.map((s) => s._id);

  const [totalFaculty, allSubjects, allClasses, allSemesters, records, attendances, predictions] =
    await Promise.all([
      User.countDocuments({ role: 'faculty', isActive: true }),
      Subject.find({ isActive: true, ...(subjectFilter ? { _id: { $in: subjectFilter } } : {}) }).lean(),
      ClassGroup.find({ isActive: true }).lean(),
      Semester.find({ isActive: true }).sort({ number: 1 }).lean(),
      AcademicRecord.find({
        studentId: { $in: sIds },
        ...(semesterId ? { semesterId } : {}),
        ...(subjectId ? { subjectId } : subjectFilter ? { subjectId: { $in: subjectFilter } } : {}),
      }).lean(),
      Attendance.find({
        studentId: { $in: sIds },
        ...(semesterId ? { semesterId } : {}),
        ...(subjectId ? { subjectId } : subjectFilter ? { subjectId: { $in: subjectFilter } } : {}),
      }).lean(),
      Prediction.find({
        studentId: { $in: sIds },
        ...(subjectId ? { subjectId } : subjectFilter ? { subjectId: { $in: subjectFilter } } : {}),
      })
        .sort({ predictedAt: -1 })
        .lean(),
    ]);

  // Latest prediction per student+subject
  const latestMap = new Map();
  for (const p of predictions) {
    const k = `${p.studentId}:${p.subjectId}`;
    if (!latestMap.has(k)) latestMap.set(k, p);
  }
  const latestPreds = [...latestMap.values()];

  const distribution = { Excellent: 0, Good: 0, Average: 0, 'At Risk': 0 };
  const predByStudent = new Map();
  for (const p of latestPreds) {
    const sid = String(p.studentId);
    if (!predByStudent.has(sid)) predByStudent.set(sid, []);
    predByStudent.get(sid).push(p);
  }
  const supportStudents = [];
  const profileMap = new Map(
    (await StudentProfile.find({ userId: { $in: sIds } }).lean()).map((p) => [String(p.userId), p])
  );
  const subjMap = new Map(allSubjects.map((s) => [String(s._id), s]));

  for (const s of students) {
    const list = predByStudent.get(String(s._id)) || [];
    if (list.length > 0) {
      const avg = list.reduce((a, r) => a + r.predicted, 0) / list.length;
      const cat =
        avg >= (settings.excellentMin ?? 85)
          ? 'Excellent'
          : avg >= (settings.goodMin ?? 70)
          ? 'Good'
          : avg >= (settings.atRiskMax ?? 50)
          ? 'Average'
          : 'At Risk';
      distribution[cat] += 1;
    }

    const flagged = list.filter((p) => p.needsSupport);
    if (flagged.length > 0) {
      const worst = [...flagged].sort((a, b) => a.predicted - b.predicted)[0];
      const att = attendances.find(
        (a) => String(a.studentId) === String(s._id) && String(a.subjectId) === String(worst.subjectId)
      );
      const subj = subjMap.get(String(worst.subjectId));
      supportStudents.push({
        studentId: s._id,
        name: s.name,
        registerNo: profileMap.get(String(s._id))?.registerNo || '',
        subjectCode: subj?.code || '',
        subjectName: subj?.name || '',
        predicted: worst.predicted,
        lower: worst.lower,
        upper: worst.upper,
        attendancePct: att && att.held > 0 ? Number(((att.attended / att.held) * 100).toFixed(1)) : null,
        reasons: worst.supportReasons || [],
      });
    }
  }
  supportStudents.sort((a, b) => a.predicted - b.predicted);

  // Subject averages (Internal vs Predicted Final)
  const subjectAverages = allSubjects.map((subj) => {
    const sid = String(subj._id);
    const sRecs = records.filter((r) => String(r.subjectId) === sid && typeof r.internal === 'number');
    const sPreds = latestPreds.filter((p) => String(p.subjectId) === sid);
    const avgInt = sRecs.length ? Number((sRecs.reduce((a, r) => a + r.internal, 0) / sRecs.length).toFixed(1)) : 0;
    const avgPred = sPreds.length ? Number((sPreds.reduce((a, p) => a + p.predicted, 0) / sPreds.length).toFixed(1)) : 0;
    return { code: subj.code, name: subj.name, internalAvg: avgInt, predictedAvg: avgPred, count: sRecs.length };
  });

  // Semester trends
  const semesterTrends = [];
  for (const sem of allSemesters) {
    const semRecs = await AcademicRecord.find({ studentId: { $in: sIds }, semesterId: sem._id }).lean();
    const vals = semRecs
      .map((r) => (typeof r.final === 'number' ? r.final : r.internal))
      .filter((v) => typeof v === 'number');
    if (vals.length > 0) {
      semesterTrends.push({
        semesterId: sem._id,
        label: `Sem ${sem.number}`,
        average: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)),
      });
    }
  }

  const mlHealth = await mlClient.getHealth();
  const recordsVerifiedPct =
    records.length > 0
      ? Number(((records.filter((r) => typeof r.internal === 'number' && typeof r.assignment === 'number').length / records.length) * 100).toFixed(1))
      : 0;

  return res.json({
    totals: {
      students: students.length,
      faculty: totalFaculty,
      subjects: allSubjects.length,
      classes: allClasses.length,
      supportCount: supportStudents.length,
      recordsVerifiedPct,
    },
    distribution,
    supportStudents,
    subjectAverages: subjectAverages.filter((s) => s.count > 0 || s.predictedAvg > 0),
    semesterTrends,
    filters: { classes: allClasses, semesters: allSemesters, subjects: allSubjects },
    mlHealth,
  });
}

// --- Reports ---
async function downloadStudentReport(req, res) {
  const studentId = req.params.id;
  if (req.user.role === 'student' && String(req.user._id) !== String(studentId)) {
    throw new AppError(403, 'FORBIDDEN', 'You can only download your own report.');
  }
  if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (!scope.studentIds.includes(String(studentId))) {
      throw new AppError(403, 'FORBIDDEN', 'You can only download reports for assigned students.');
    }
  }

  const user = await User.findById(studentId).lean();
  if (!user) throw new AppError(404, 'NOT_FOUND', 'Student not found.');
  const profile = await StudentProfile.findOne({ userId: studentId }).lean();
  const classGroup = profile?.classId ? await ClassGroup.findById(profile.classId).lean() : null;
  const semester = await Semester.findOne({ isCurrent: true }).lean();
  const settings = await getSettings();

  const [enrollments, records, allRecords, attendances, recommendations, overallPrediction] = await Promise.all([
    Enrollment.find({ studentId, ...(semester ? { semesterId: semester._id } : {}) })
      .populate('subjectId', 'code name credits')
      .lean(),
    AcademicRecord.find({ studentId, ...(semester ? { semesterId: semester._id } : {}) }).lean(),
    AcademicRecord.find({ studentId }).populate('semesterId', 'number').lean(),
    Attendance.find({ studentId, ...(semester ? { semesterId: semester._id } : {}) }).lean(),
    Recommendation.find({ studentId, status: 'Active' }).sort({ priority: 1 }).lean(),
    computeOverallPrediction(studentId, semester?._id || null),
  ]);

  const subjectsData = [];
  for (const e of enrollments) {
    if (!e.subjectId) continue;
    const sid = e.subjectId._id;
    const rec = records.find((r) => String(r.subjectId) === String(sid));
    const att = attendances.find((a) => String(a.subjectId) === String(sid));
    const pred = await Prediction.findOne({ studentId, subjectId: sid }).sort({ predictedAt: -1 }).lean();
    const score = computeSubjectScore({ internal: rec?.internal, assignment: rec?.assignment, previous: rec?.previous }, settings);
    const { status } = classifySubjectScore(score, settings);
    subjectsData.push({
      code: e.subjectId.code,
      name: e.subjectId.name,
      internal: rec?.internal ?? null,
      assignment: rec?.assignment ?? null,
      previous: rec?.previous ?? null,
      attendancePct: att && att.held > 0 ? Number(((att.attended / att.held) * 100).toFixed(1)) : null,
      predicted: pred?.predicted ?? null,
      lower: pred?.lower ?? null,
      upper: pred?.upper ?? null,
      category: pred?.category ?? null,
      score,
      status,
    });
  }

  // Semester trends
  const bySem = new Map();
  for (const r of allRecords) {
    const semNo = r.semesterId?.number;
    if (!semNo) continue;
    const val = typeof r.final === 'number' ? r.final : r.internal;
    if (typeof val !== 'number') continue;
    if (!bySem.has(semNo)) bySem.set(semNo, []);
    bySem.get(semNo).push(val);
  }
  const semesterTrends = [...bySem.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([semNo, vals]) => ({
      label: `Sem ${semNo}`,
      average: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)),
      isPredicted: false,
    }));
  if (overallPrediction) {
    semesterTrends.push({
      label: 'Est.',
      average: overallPrediction.predicted,
      isPredicted: true,
    });
  }

  const pdfBuffer = await generateStudentReportPDF({
    user,
    profile,
    classGroup,
    semester,
    overallPrediction,
    subjectsData,
    recommendations,
    semesterTrends,
  });

  const fileName = `SPPRS_Report_${profile?.registerNo || studentId}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  return res.send(pdfBuffer);
}

async function exportSummaryCsv(_req, res) {
  const profiles = await StudentProfile.find().populate('userId', 'name email').populate('classId', 'name').lean();
  const lines = ['registerNo,name,class,averageInternal,attendancePct,predictedOverall,category'];

  for (const p of profiles) {
    if (!p.userId) continue;
    const [recs, atts, overall] = await Promise.all([
      AcademicRecord.find({ studentId: p.userId._id }).lean(),
      Attendance.find({ studentId: p.userId._id }).lean(),
      computeOverallPrediction(p.userId._id),
    ]);
    const ints = recs.map((r) => r.internal).filter((v) => typeof v === 'number');
    const avgInt = ints.length ? (ints.reduce((a, b) => a + b, 0) / ints.length).toFixed(1) : '';
    const held = atts.reduce((s, a) => s + a.held, 0);
    const attended = atts.reduce((s, a) => s + a.attended, 0);
    const attPct = held > 0 ? ((attended / held) * 100).toFixed(1) : '';
    lines.push(
      [
        p.registerNo,
        `"${String(p.userId.name).replace(/"/g, '""')}"`,
        `"${String(p.classId?.name || '').replace(/"/g, '""')}"`,
        avgInt,
        attPct,
        overall?.predicted ?? '',
        overall?.category ?? '',
      ].join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="SPPRS_Summary_Export.csv"');
  return res.send(lines.join('\n'));
}

// --- ML Models (Admin) ---
async function listModels(_req, res) {
  try {
    const registry = await mlClient.listModels();
    const health = await mlClient.getHealth();
    return res.json({ ...registry, health });
  } catch (err) {
    throw new AppError(503, 'ML_SERVICE_UNAVAILABLE', 'ML prediction service is currently offline.');
  }
}

async function triggerTrainModel(req, res) {
  try {
    const seed = Number(req.body?.seed || 42);
    const dataSource = req.body?.dataSource === 'institutional' ? 'institutional' : 'synthetic';
    const activate = String(req.body?.activate || 'false') === 'true';
    const out = await mlClient.trainModel({
      buffer: req.file?.buffer || null,
      filename: req.file?.originalname || null,
      seed,
      dataSource,
      activate,
    });
    await logAudit({
      actorId: req.user._id,
      action: 'TRAIN_MODEL',
      entity: 'MLModel',
      entityId: out.model?.version,
      newValue: { algorithm: out.model?.algorithm, dataSource, seed, status: out.model?.status },
    });
    return res.status(201).json(out);
  } catch (err) {
    const status = err.status === 400 ? 400 : 503;
    throw new AppError(status, status === 400 ? 'TRAINING_INVALID' : 'ML_SERVICE_UNAVAILABLE', err.message);
  }
}

async function activateModelVersion(req, res) {
  try {
    const out = await mlClient.activateModel(req.params.version);
    await logAudit({
      actorId: req.user._id,
      action: 'ACTIVATE_MODEL',
      entity: 'MLModel',
      entityId: req.params.version,
      newValue: { active_version: req.params.version },
    });
    return res.json(out);
  } catch (err) {
    const status = err.response?.status === 404 ? 404 : 503;
    throw new AppError(status, status === 404 ? 'MODEL_NOT_FOUND' : 'ML_SERVICE_UNAVAILABLE', err.message);
  }
}

module.exports = {
  getPredictions,
  runPrediction,
  runWhatIf,
  getRecommendations,
  getStudyPlans,
  regenerateStudyPlan,
  updateTaskStatus,
  listResources,
  createResource,
  updateResource,
  listNotifications,
  markNotificationRead,
  listAchievements,
  getAnalytics,
  downloadStudentReport,
  exportSummaryCsv,
  listModels,
  triggerTrainModel,
  activateModelVersion,
};
