const {
  AcademicRecord,
  Attendance,
  Enrollment,
  Prediction,
  Semester,
  StudentProfile,
  StudyLog,
  Subject,
} = require('../models');
const mlClient = require('./mlClient');
const { getSettings, classifyMarks } = require('./settingsService');
const { regenerateRecommendationsForStudent } = require('./recommendationService');

async function buildFeaturesForSubject(studentId, subjectId, semesterId) {
  const [profile, subject, record, attendance, prevRecords, studyLogs] = await Promise.all([
    StudentProfile.findOne({ userId: studentId }).lean(),
    Subject.findById(subjectId).lean(),
    AcademicRecord.findOne({ studentId, subjectId, semesterId }).lean(),
    Attendance.findOne({ studentId, subjectId, semesterId }).lean(),
    AcademicRecord.find({ studentId, semesterId: { $ne: semesterId } }).lean(),
    StudyLog.find({ studentId }).sort({ date: -1 }).limit(30).lean(),
  ]);

  const missing = [];
  const prevMarks =
    typeof record?.previous === 'number'
      ? record.previous
      : typeof profile?.entrancePercentage === 'number'
      ? profile.entrancePercentage
      : null;

  if (prevMarks === null) missing.push('previous_semester_marks');

  let prevOverall = null;
  const historicNums = prevRecords
    .map((r) => (typeof r.final === 'number' ? r.final : r.internal))
    .filter((v) => typeof v === 'number');
  if (historicNums.length > 0) {
    prevOverall = Number((historicNums.reduce((a, b) => a + b, 0) / historicNums.length).toFixed(1));
  } else if (prevMarks !== null) {
    prevOverall = prevMarks;
  } else {
    missing.push('previous_overall_performance');
  }

  const internalMarks = typeof record?.internal === 'number' ? record.internal : null;
  if (internalMarks === null) missing.push('internal_marks');

  const assignmentScore = typeof record?.assignment === 'number' ? record.assignment : null;
  if (assignmentScore === null) missing.push('assignment_score');

  const attendancePct =
    attendance && attendance.held > 0
      ? Number(((attendance.attended / attendance.held) * 100).toFixed(1))
      : null;
  if (attendancePct === null) missing.push('attendance_percentage');

  const uniqueDates = new Set(studyLogs.map((l) => l.date));
  const avgStudyHours =
    uniqueDates.size > 0
      ? Number(
          Math.min(
            16,
            studyLogs.reduce((acc, l) => acc + l.hours, 0) / Math.max(uniqueDates.size, 1)
          ).toFixed(2)
        )
      : null;
  if (avgStudyHours === null) missing.push('study_hours_per_day');

  if (!subject?.code) missing.push('subject_code');

  return {
    missing,
    features: {
      previous_semester_marks: prevMarks,
      previous_overall_performance: prevOverall,
      internal_marks: internalMarks,
      assignment_score: assignmentScore,
      attendance_percentage: attendancePct,
      study_hours_per_day: avgStudyHours,
      subject_code: subject?.code || null,
    },
    subject,
    record,
  };
}

async function runPredictionForSubject(studentId, subjectId, semesterIdOverride = null) {
  const settings = await getSettings();
  let semesterId = semesterIdOverride;
  if (!semesterId) {
    const current = await Semester.findOne({ isCurrent: true }).lean();
    semesterId = current?._id;
  }

  const { missing, features, subject, record } = await buildFeaturesForSubject(
    studentId,
    subjectId,
    semesterId
  );

  if (missing.length > 0) {
    return {
      ok: false,
      status: 'missing_inputs',
      subjectId,
      subjectCode: subject?.code || null,
      missing,
    };
  }

  const attThreshold = settings.attendanceThreshold ?? 75;
  const dropThreshold = settings.dropFlagThreshold ?? 15;

  try {
    const mlRes = await mlClient.predictOne(features);
    const category = classifyMarks(mlRes.predicted_marks, settings);
    const supportReasons = [];
    if (category === 'At Risk') supportReasons.push(`Predicted marks below ${settings.atRiskMax ?? 50}`);
    if (features.attendance_percentage < attThreshold) {
      supportReasons.push(`Attendance below ${attThreshold}%`);
    }
    if (
      typeof record?.previous === 'number' &&
      typeof record?.internal === 'number' &&
      record.previous - record.internal >= dropThreshold
    ) {
      supportReasons.push(`Marks dropped by ${(record.previous - record.internal).toFixed(1)} points`);
    }

    const saved = await Prediction.create({
      studentId,
      subjectId,
      semesterId,
      inputs: features,
      predicted: mlRes.predicted_marks,
      lower: mlRes.lower_bound,
      upper: mlRes.upper_bound,
      category,
      needsSupport: supportReasons.length > 0,
      supportReasons,
      factors: mlRes.factors || [],
      factorDetails: mlRes.factor_details || [],
      modelVersion: mlRes.model_version,
      dataSource: mlRes.data_source || 'synthetic',
      status: 'fresh',
      predictedAt: new Date(),
    });

    return { ok: true, status: 'fresh', prediction: saved.toObject(), fallback: false };
  } catch (err) {
    // Graceful degradation (FR-PRE-09 / TC-19): return last saved prediction with its date.
    const lastSaved = await Prediction.findOne({ studentId, subjectId })
      .sort({ predictedAt: -1 })
      .lean();
    if (lastSaved) {
      return {
        ok: true,
        status: 'fallback',
        fallback: true,
        message: 'Prediction service is temporarily unavailable. Showing your last saved estimate.',
        prediction: { ...lastSaved, status: 'fallback' },
      };
    }
    return {
      ok: false,
      status: 'service_unavailable',
      subjectId,
      subjectCode: subject?.code || null,
      message: 'Prediction service is unavailable and no prior estimate is saved yet.',
    };
  }
}

async function runPredictionsForStudent(studentId, semesterIdOverride = null) {
  let semesterId = semesterIdOverride;
  if (!semesterId) {
    const current = await Semester.findOne({ isCurrent: true }).lean();
    semesterId = current?._id;
  }

  const enrollments = await Enrollment.find({
    studentId,
    ...(semesterId ? { semesterId } : {}),
  }).lean();

  const results = [];
  for (const enr of enrollments) {
    const r = await runPredictionForSubject(studentId, enr.subjectId, semesterId);
    results.push(r);
  }

  await regenerateRecommendationsForStudent(studentId, semesterId);

  const overall = await computeOverallPrediction(studentId, semesterId);
  return { results, overall };
}

async function computeOverallPrediction(studentId, semesterIdOverride = null) {
  const settings = await getSettings();
  let semesterId = semesterIdOverride;
  if (!semesterId) {
    const current = await Semester.findOne({ isCurrent: true }).lean();
    semesterId = current?._id;
  }

  const enrollments = await Enrollment.find({
    studentId,
    ...(semesterId ? { semesterId } : {}),
  }).lean();
  if (enrollments.length === 0) return null;

  const subjectIds = enrollments.map((e) => e.subjectId);
  const subjects = await Subject.find({ _id: { $in: subjectIds } }).lean();
  const creditMap = new Map(subjects.map((s) => [String(s._id), s.credits || 3]));

  let weightedSum = 0;
  let weightedLower = 0;
  let weightedUpper = 0;
  let totalCredits = 0;
  let modelVersion = null;
  let dataSource = 'synthetic';
  let latestDate = null;

  for (const sid of subjectIds) {
    const latest = await Prediction.findOne({ studentId, subjectId: sid })
      .sort({ predictedAt: -1 })
      .lean();
    if (!latest) continue;
    const credits = creditMap.get(String(sid)) || 3;
    weightedSum += latest.predicted * credits;
    weightedLower += latest.lower * credits;
    weightedUpper += latest.upper * credits;
    totalCredits += credits;
    modelVersion = latest.modelVersion;
    dataSource = latest.dataSource || 'synthetic';
    if (!latestDate || latest.predictedAt > latestDate) latestDate = latest.predictedAt;
  }

  if (totalCredits === 0) return null;

  const predicted = Number((weightedSum / totalCredits).toFixed(1));
  return {
    predicted,
    lower: Number((weightedLower / totalCredits).toFixed(1)),
    upper: Number((weightedUpper / totalCredits).toFixed(1)),
    category: classifyMarks(predicted, settings),
    totalCredits,
    modelVersion,
    dataSource,
    predictedAt: latestDate,
  };
}

async function simulateWhatIf(studentId, subjectId, overrides, semesterIdOverride = null) {
  let semesterId = semesterIdOverride;
  if (!semesterId) {
    const current = await Semester.findOne({ isCurrent: true }).lean();
    semesterId = current?._id;
  }
  const settings = await getSettings();
  const { missing, features, subject } = await buildFeaturesForSubject(studentId, subjectId, semesterId);

  const merged = { ...features };
  if (typeof overrides.study_hours_per_day === 'number') {
    merged.study_hours_per_day = overrides.study_hours_per_day;
  }
  if (typeof overrides.attendance_percentage === 'number') {
    merged.attendance_percentage = overrides.attendance_percentage;
  }
  if (typeof overrides.internal_marks === 'number') {
    merged.internal_marks = overrides.internal_marks;
  }
  if (typeof overrides.assignment_score === 'number') {
    merged.assignment_score = overrides.assignment_score;
  }

  const stillMissing = Object.entries(merged)
    .filter(([, v]) => v === null || v === undefined)
    .map(([k]) => k);

  if (stillMissing.length > 0) {
    return { ok: false, missing: stillMissing.length ? stillMissing : missing };
  }

  const mlRes = await mlClient.predictOne(merged);
  return {
    ok: true,
    simulated: true,
    saved: false,
    subjectCode: subject?.code,
    inputs: merged,
    predicted: mlRes.predicted_marks,
    lower: mlRes.lower_bound,
    upper: mlRes.upper_bound,
    category: classifyMarks(mlRes.predicted_marks, settings),
    factors: mlRes.factors || [],
    factorDetails: mlRes.factor_details || [],
    modelVersion: mlRes.model_version,
    dataSource: mlRes.data_source || 'synthetic',
  };
}

module.exports = {
  buildFeaturesForSubject,
  runPredictionForSubject,
  runPredictionsForStudent,
  computeOverallPrediction,
  simulateWhatIf,
};
