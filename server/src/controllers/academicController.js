const { parse } = require('csv-parse/sync');
const {
  AcademicRecord,
  Attendance,
  Enrollment,
  Semester,
  StudentProfile,
  StudyLog,
  Subject,
} = require('../models');
const { AppError } = require('../utils/errors');
const { canFacultyAccessSubjectClass, getFacultyScope } = require('../middleware/auth');
const { logAudit } = require('../services/auditService');
const { runPredictionsForStudent } = require('../services/predictionService');
const { evaluateAchievements, regenerateRecommendationsForStudent } = require('../services/recommendationService');
const { getSettings, computeSubjectScore, classifySubjectScore } = require('../services/settingsService');

// Exact SRS Appendix B CSV headers
const REQUIRED_CSV_HEADERS = [
  'registerNo',
  'subjectCode',
  'semester',
  'internal',
  'assignment',
  'classesHeld',
  'classesAttended',
];

async function getRecords(req, res) {
  const settings = await getSettings();
  const query = {};
  if (req.query.semesterId) query.semesterId = req.query.semesterId;
  if (req.query.subjectId) query.subjectId = req.query.subjectId;

  if (req.user.role === 'student') {
    query.studentId = req.user._id;
  } else if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (req.query.studentId) {
      if (!scope.studentIds.includes(String(req.query.studentId))) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot view records for this student.');
      }
      query.studentId = req.query.studentId;
    } else {
      query.studentId = { $in: scope.studentIds };
    }
    if (!query.subjectId) {
      query.subjectId = { $in: scope.subjectIds };
    } else if (!scope.subjectIds.includes(String(query.subjectId))) {
      throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this subject.');
    }
  } else if (req.query.studentId) {
    query.studentId = req.query.studentId;
  }

  const records = await AcademicRecord.find(query)
    .populate('studentId', 'name email')
    .populate('subjectId', 'code name credits semesterNo')
    .populate('semesterId', 'number academicYear isCurrent')
    .lean();

  const existingKeys = new Set(
    records.map((r) => `${r.studentId?._id}:${r.subjectId?._id}:${r.semesterId?._id}`)
  );

  // Include enrolled students who don't yet have an AcademicRecord row so faculty can enter first marks.
  const combined = [...records];
  if (String(req.query.includeEnrolled || 'false') === 'true') {
    const enrollments = await Enrollment.find(query)
      .populate('studentId', 'name email')
      .populate('subjectId', 'code name credits semesterNo')
      .populate('semesterId', 'number academicYear isCurrent')
      .lean();
    for (const enr of enrollments) {
      if (!enr.studentId || !enr.subjectId || !enr.semesterId) continue;
      const key = `${enr.studentId._id}:${enr.subjectId._id}:${enr.semesterId._id}`;
      if (!existingKeys.has(key)) {
        combined.push({
          _id: `enr-${enr._id}`,
          studentId: enr.studentId,
          subjectId: enr.subjectId,
          semesterId: enr.semesterId,
          internal: null,
          assignment: null,
          previous: null,
          final: null,
        });
      }
    }
  }

  const studentIds = [...new Set(combined.map((r) => String(r.studentId?._id)).filter(Boolean))];
  const [profiles, attDocs] = await Promise.all([
    StudentProfile.find({ userId: { $in: studentIds } }).select('userId registerNo').lean(),
    Attendance.find({ studentId: { $in: studentIds } }).lean(),
  ]);
  const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));
  const attMap = new Map(
    attDocs.map((a) => [`${a.studentId}:${a.subjectId}:${a.semesterId}`, a])
  );

  const items = combined.map((r) => {
    const profile = profileMap.get(String(r.studentId?._id));
    const att = attMap.get(`${r.studentId?._id}:${r.subjectId?._id}:${r.semesterId?._id}`);
    const score = computeSubjectScore({ internal: r.internal, assignment: r.assignment, previous: r.previous }, settings);
    const { status, level } = classifySubjectScore(score, settings);
    return {
      ...r,
      registerNo: profile?.registerNo || '',
      classesHeld: att?.held ?? 0,
      classesAttended: att?.attended ?? 0,
      attendancePct: att && att.held > 0 ? Number(((att.attended / att.held) * 100).toFixed(1)) : null,
      subjectScore: score,
      status,
      level,
    };
  });

  items.sort((a, b) => (a.registerNo || '').localeCompare(b.registerNo || ''));

  return res.json({ items });
}

async function upsertRecords(req, res) {
  const { entries } = req.body;
  const affectedStudents = new Set();
  const updated = [];

  for (const entry of entries) {
    if (req.user.role === 'faculty') {
      const ok = await canFacultyAccessSubjectClass(req.user._id, entry);
      if (!ok) {
        throw new AppError(403, 'FORBIDDEN', 'You are not assigned to edit marks for this subject/class.');
      }
    }

    const filter = {
      studentId: entry.studentId,
      subjectId: entry.subjectId,
      semesterId: entry.semesterId,
    };
    const existing = await AcademicRecord.findOne(filter).lean();

    const updateFields = { updatedBy: req.user._id };
    for (const k of ['internal', 'assignment', 'previous', 'final']) {
      if (entry[k] !== undefined) updateFields[k] = entry[k];
    }

    const saved = await AcademicRecord.findOneAndUpdate(
      filter,
      { $set: updateFields },
      { upsert: true, new: true, runValidators: true }
    );

    await Enrollment.updateOne(filter, { $setOnInsert: filter }, { upsert: true });

    await logAudit({
      actorId: req.user._id,
      action: existing ? 'UPDATE_MARKS' : 'CREATE_MARKS',
      entity: 'AcademicRecord',
      entityId: saved._id,
      oldValue: existing
        ? {
            internal: existing.internal,
            assignment: existing.assignment,
            previous: existing.previous,
            final: existing.final,
          }
        : null,
      newValue: {
        internal: saved.internal,
        assignment: saved.assignment,
        previous: saved.previous,
        final: saved.final,
      },
    });

    updated.push(saved);
    affectedStudents.add(`${entry.studentId}:${entry.semesterId}`);
  }

  // Trigger prediction + recommendation refresh gracefully (UC-06: if ML fails, marks remain saved!).
  const predictionResults = [];
  for (const key of affectedStudents) {
    const [studentId, semesterId] = key.split(':');
    const predOut = await runPredictionsForStudent(studentId, semesterId).catch(() => null);
    predictionResults.push({ studentId, refreshed: Boolean(predOut) });
  }

  return res.json({ updatedCount: updated.length, items: updated, predictionResults });
}

async function importRecordsCsv(req, res) {
  if (!req.file) {
    throw new AppError(400, 'NO_FILE', 'Please upload a CSV file.');
  }
  const previewOnly = String(req.query.preview || req.body.preview || 'false') === 'true';

  const rawText = req.file.buffer.toString('utf8').replace(/^\uFEFF/, '');
  let rows;
  let headers;
  try {
    rows = parse(rawText, {
      columns: (hdr) => {
        headers = hdr.map((h) => String(h).trim());
        return headers;
      },
      skip_empty_lines: true,
      trim: true,
    });
  } catch (err) {
    throw new AppError(400, 'INVALID_CSV', `Could not parse CSV file: ${err.message}`);
  }

  if (!headers || !REQUIRED_CSV_HEADERS.every((h) => headers.includes(h))) {
    throw new AppError(
      400,
      'INVALID_CSV_HEADERS',
      `CSV must include exact headers: ${REQUIRED_CSV_HEADERS.join(', ')}.`,
      [{ field: 'file', message: `Found headers: ${(headers || []).join(', ')}` }]
    );
  }

  const profiles = await StudentProfile.find().lean();
  const profileByReg = new Map(profiles.map((p) => [p.registerNo.toUpperCase(), p]));
  const subjects = await Subject.find().lean();
  const subjByCode = new Map(subjects.map((s) => [s.code.toUpperCase(), s]));
  const semesters = await Semester.find().lean();

  const validRows = [];
  const rejectedRows = [];

  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    const rowNum = i + 2; // +1 header, +1 1-indexed
    const regNo = String(r.registerNo || '').toUpperCase().trim();
    const subjectCode = String(r.subjectCode || '').toUpperCase().trim();
    const semNo = Number(r.semester);
    const internal = Number(r.internal);
    const assignment = Number(r.assignment);
    const classesHeld = Number(r.classesHeld);
    const classesAttended = Number(r.classesAttended);

    const errors = [];
    const profile = profileByReg.get(regNo);
    if (!profile) errors.push(`Unknown registerNo '${regNo}'`);
    const subj = subjByCode.get(subjectCode);
    if (!subj) errors.push(`Unknown subjectCode '${subjectCode}'`);
    const semDoc = semesters.find((s) => s.number === semNo && s.isCurrent) || semesters.find((s) => s.number === semNo);
    if (!semDoc) errors.push(`Unknown semester '${r.semester}'`);

    if (!Number.isFinite(internal) || internal < 0 || internal > 100) {
      errors.push(`Internal mark (${r.internal}) must be between 0 and 100`);
    }
    if (!Number.isFinite(assignment) || assignment < 0 || assignment > 100) {
      errors.push(`Assignment score (${r.assignment}) must be between 0 and 100`);
    }
    if (!Number.isFinite(classesHeld) || classesHeld < 0) {
      errors.push(`classesHeld (${r.classesHeld}) must be >= 0`);
    }
    if (!Number.isFinite(classesAttended) || classesAttended < 0) {
      errors.push(`classesAttended (${r.classesAttended}) must be >= 0`);
    } else if (Number.isFinite(classesHeld) && classesAttended > classesHeld) {
      errors.push(`Classes attended (${classesAttended}) cannot exceed classes held (${classesHeld})`);
    }

    if (errors.length === 0 && req.user.role === 'faculty') {
      const allowed = await canFacultyAccessSubjectClass(req.user._id, {
        studentId: profile.userId,
        subjectId: subj._id,
        semesterId: semDoc._id,
      });
      if (!allowed) errors.push(`Not assigned to ${subjectCode} for this student's class`);
    }

    if (errors.length > 0) {
      rejectedRows.push({
        row: rowNum,
        registerNo: regNo,
        subjectCode,
        reason: errors.join('; '),
        raw: r,
      });
    } else {
      validRows.push({
        row: rowNum,
        registerNo: regNo,
        subjectCode,
        semester: semNo,
        studentId: profile.userId,
        subjectId: subj._id,
        semesterId: semDoc._id,
        internal,
        assignment,
        classesHeld,
        classesAttended,
      });
    }
  }

  if (previewOnly) {
    return res.json({
      preview: true,
      headers: REQUIRED_CSV_HEADERS,
      totalRows: rows.length,
      validCount: validRows.length,
      rejectedCount: rejectedRows.length,
      validRows,
      rejectedRows,
    });
  }

  let created = 0;
  let updated = 0;
  const affected = new Set();

  for (const item of validRows) {
    const filter = { studentId: item.studentId, subjectId: item.subjectId, semesterId: item.semesterId };
    const existing = await AcademicRecord.findOne(filter).lean();

    await AcademicRecord.findOneAndUpdate(
      filter,
      { $set: { internal: item.internal, assignment: item.assignment, updatedBy: req.user._id } },
      { upsert: true, new: true }
    );
    await Attendance.findOneAndUpdate(
      filter,
      { $set: { held: item.classesHeld, attended: item.classesAttended, updatedBy: req.user._id } },
      { upsert: true, new: true }
    );
    await Enrollment.updateOne(filter, { $setOnInsert: filter }, { upsert: true });

    await logAudit({
      actorId: req.user._id,
      action: existing ? 'CSV_UPDATE_MARKS' : 'CSV_CREATE_MARKS',
      entity: 'AcademicRecord',
      entityId: `${item.registerNo}:${item.subjectCode}`,
      oldValue: existing ? { internal: existing.internal, assignment: existing.assignment } : null,
      newValue: { internal: item.internal, assignment: item.assignment, classesHeld: item.classesHeld, classesAttended: item.classesAttended },
    });

    if (existing) updated += 1;
    else created += 1;
    affected.add(`${item.studentId}:${item.semesterId}`);
  }

  for (const key of affected) {
    const [studentId, semesterId] = key.split(':');
    await runPredictionsForStudent(studentId, semesterId).catch(() => null);
  }

  return res.json({
    preview: false,
    totalRows: rows.length,
    created,
    updated,
    rejectedCount: rejectedRows.length,
    rejectedRows,
  });
}

async function getAttendance(req, res) {
  const query = {};
  if (req.query.semesterId) query.semesterId = req.query.semesterId;
  if (req.query.subjectId) query.subjectId = req.query.subjectId;
  if (req.user.role === 'student') {
    query.studentId = req.user._id;
  } else if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (req.query.studentId) {
      if (!scope.studentIds.includes(String(req.query.studentId))) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot view attendance for this student.');
      }
      query.studentId = req.query.studentId;
    } else {
      query.studentId = { $in: scope.studentIds };
    }
    if (!query.subjectId) {
      query.subjectId = { $in: scope.subjectIds };
    } else if (!scope.subjectIds.includes(String(query.subjectId))) {
      throw new AppError(403, 'FORBIDDEN', 'You are not assigned to this subject.');
    }
  } else if (req.query.studentId) {
    query.studentId = req.query.studentId;
  }

  const items = await Attendance.find(query)
    .populate('studentId', 'name email')
    .populate('subjectId', 'code name')
    .populate('semesterId', 'number academicYear isCurrent');
  return res.json({ items });
}

async function upsertAttendance(req, res) {
  const { entries } = req.body;
  const affected = new Set();
  const savedItems = [];

  for (const entry of entries) {
    if (req.user.role === 'faculty') {
      const ok = await canFacultyAccessSubjectClass(req.user._id, entry);
      if (!ok) {
        throw new AppError(403, 'FORBIDDEN', 'You are not assigned to edit attendance for this subject/class.');
      }
    }
    const filter = {
      studentId: entry.studentId,
      subjectId: entry.subjectId,
      semesterId: entry.semesterId,
    };
    const existing = await Attendance.findOne(filter).lean();
    const saved = await Attendance.findOneAndUpdate(
      filter,
      { $set: { held: entry.held, attended: entry.attended, updatedBy: req.user._id } },
      { upsert: true, new: true }
    );
    await logAudit({
      actorId: req.user._id,
      action: existing ? 'UPDATE_ATTENDANCE' : 'CREATE_ATTENDANCE',
      entity: 'Attendance',
      entityId: saved._id,
      oldValue: existing ? { held: existing.held, attended: existing.attended } : null,
      newValue: { held: saved.held, attended: saved.attended },
    });
    savedItems.push(saved);
    affected.add(`${entry.studentId}:${entry.semesterId}`);
  }

  for (const key of affected) {
    const [studentId, semesterId] = key.split(':');
    await runPredictionsForStudent(studentId, semesterId).catch(() => null);
  }

  return res.json({ updatedCount: savedItems.length, items: savedItems });
}

async function getStudyLogs(req, res) {
  const query = {};
  if (req.user.role === 'student') {
    query.studentId = req.user._id;
  } else if (req.user.role === 'faculty') {
    const scope = await getFacultyScope(req.user._id);
    if (req.query.studentId && !scope.studentIds.includes(String(req.query.studentId))) {
      throw new AppError(403, 'FORBIDDEN', 'Not permitted to view this student.');
    }
    query.studentId = req.query.studentId || { $in: scope.studentIds };
  } else if (req.query.studentId) {
    query.studentId = req.query.studentId;
  }

  const items = await StudyLog.find(query)
    .populate('subjectId', 'code name')
    .sort({ date: -1, createdAt: -1 })
    .lean();

  const uniqueDates = new Set(items.map((l) => l.date));
  const totalHours = Number(items.reduce((s, l) => s + l.hours, 0).toFixed(1));
  const avgDailyHours = uniqueDates.size > 0 ? Number((totalHours / uniqueDates.size).toFixed(2)) : 0;

  return res.json({ items, totalHours, avgDailyHours });
}

async function createStudyLog(req, res) {
  const { subjectId, date, hours, notes } = req.body;
  const todayISO = new Date().toISOString().slice(0, 10);
  if (date > todayISO) {
    throw new AppError(400, 'FUTURE_DATE', 'Study hours cannot be logged for a future date.', [
      { field: 'date', message: 'Choose today or an earlier date.' },
    ]);
  }

  const existingLogs = await StudyLog.find({ studentId: req.user._id, date }).lean();
  const existingTotal = existingLogs.reduce((s, l) => s + l.hours, 0);
  if (existingTotal + hours > 16) {
    throw new AppError(
      400,
      'DAILY_LIMIT_EXCEEDED',
      `Daily study total cannot exceed 16 hours (already logged ${existingTotal.toFixed(1)} hrs on ${date}).`,
      [{ field: 'hours', message: `Max ${(16 - existingTotal).toFixed(1)} hrs remaining for ${date}.` }]
    );
  }

  const created = await StudyLog.create({
    studentId: req.user._id,
    subjectId,
    date,
    hours,
    notes: notes || '',
  });

  await regenerateRecommendationsForStudent(req.user._id).catch(() => null);
  await evaluateAchievements(req.user._id).catch(() => null);

  return res.status(201).json({ item: await created.populate('subjectId', 'code name') });
}

module.exports = {
  getRecords,
  upsertRecords,
  importRecordsCsv,
  getAttendance,
  upsertAttendance,
  getStudyLogs,
  createStudyLog,
};
