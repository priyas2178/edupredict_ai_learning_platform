const {
  AcademicRecord,
  Attendance,
  Enrollment,
  FacultyAssignment,
  Notification,
  Prediction,
  Recommendation,
  Resource,
  Semester,
  StudentProfile,
  StudyLog,
  StudyPlan,
  Subject,
  Task,
  Achievement,
} = require('../models');
const { getSettings, computeSubjectScore, classifySubjectScore } = require('./settingsService');

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function getMondayISO(date = new Date()) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return d.toISOString().slice(0, 10);
}

function addDaysISO(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function emitNotificationOnce({ userId, type, title, message, conditionKey }) {
  const existing = await Notification.findOne({ userId, conditionKey, active: true }).lean();
  if (existing) return existing;
  return Notification.create({ userId, type, title, message, conditionKey, active: true });
}

async function resolveNotificationCondition({ userId, conditionKey }) {
  await Notification.updateMany({ userId, conditionKey, active: true }, { $set: { active: false } });
}

async function awardBadge(studentId, badgeKey, title, description) {
  try {
    return await Achievement.findOneAndUpdate(
      { studentId, badgeKey },
      { $setOnInsert: { studentId, badgeKey, title, description, earnedAt: new Date() } },
      { upsert: true, new: true }
    );
  } catch {
    return null;
  }
}

async function evaluateAchievements(studentId) {
  const logs = await StudyLog.find({ studentId }).sort({ date: -1 }).lean();
  const uniqueDates = [...new Set(logs.map((l) => l.date))].sort().reverse();
  let streak = 0;
  if (uniqueDates.length > 0) {
    streak = 1;
    for (let i = 1; i < uniqueDates.length; i += 1) {
      const prev = new Date(`${uniqueDates[i - 1]}T00:00:00Z`);
      const curr = new Date(`${uniqueDates[i]}T00:00:00Z`);
      const diffDays = Math.round((prev - curr) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) streak += 1;
      else break;
    }
  }
  if (streak >= 3) {
    await awardBadge(studentId, 'streak_3', '3-Day Study Streak', 'Logged study sessions on 3 consecutive days.');
  }
  if (streak >= 7) {
    await awardBadge(studentId, 'streak_7', '7-Day Study Streak', 'Kept consistent daily study momentum for a full week.');
  }

  const completedTasks = await Task.countDocuments({ studentId, status: 'Completed' });
  if (completedTasks >= 1) {
    await awardBadge(studentId, 'first_task', 'Action Taker', 'Completed your first recommended study task.');
  }
  if (completedTasks >= 5) {
    await awardBadge(studentId, 'tasks_5', 'Plan Finisher', 'Completed 5 personalized learning plan tasks.');
  }

  const attendances = await Attendance.find({ studentId }).lean();
  if (attendances.length > 0 && attendances.every((a) => a.held > 0 && (a.attended / a.held) * 100 >= 85)) {
    await awardBadge(studentId, 'attendance_star', 'Attendance Star', 'Maintained 85%+ attendance across all subjects.');
  }

  const records = await AcademicRecord.find({ studentId }).lean();
  if (records.some((r) => typeof r.internal === 'number' && typeof r.previous === 'number' && r.internal - r.previous >= 10)) {
    await awardBadge(studentId, 'improver', 'Rising Momentum', 'Improved internal marks by 10+ points over previous semester.');
  }
}

async function computeClassesNeeded(held, attended, targetPct) {
  if (held === 0) return 0;
  const pct = (attended / held) * 100;
  if (pct >= targetPct) return 0;
  const ratio = targetPct / 100;
  const needed = Math.ceil((ratio * held - attended) / (1 - ratio));
  return Math.max(1, needed);
}

async function regenerateRecommendationsForStudent(studentId, semesterIdOverride = null) {
  const settings = await getSettings();
  const profile = await StudentProfile.findOne({ userId: studentId }).lean();
  if (!profile) return { recommendations: [], studyPlan: null, tasks: [] };

  let semesterId = semesterIdOverride;
  if (!semesterId) {
    const current = await Semester.findOne({ isCurrent: true }).lean();
    semesterId = current?._id || null;
  }

  const enrollments = await Enrollment.find({
    studentId,
    ...(semesterId ? { semesterId } : {}),
  }).lean();
  const subjectIds = enrollments.map((e) => e.subjectId);
  const subjects = await Subject.find({ _id: { $in: subjectIds }, isActive: true }).lean();
  const subjectMap = new Map(subjects.map((s) => [String(s._id), s]));

  const records = await AcademicRecord.find({
    studentId,
    subjectId: { $in: subjectIds },
    ...(semesterId ? { semesterId } : {}),
  }).lean();
  const recordMap = new Map(records.map((r) => [String(r.subjectId), r]));

  const attendances = await Attendance.find({
    studentId,
    subjectId: { $in: subjectIds },
    ...(semesterId ? { semesterId } : {}),
  }).lean();
  const attMap = new Map(attendances.map((a) => [String(a.subjectId), a]));

  const recentLogs = await StudyLog.find({ studentId })
    .sort({ date: -1 })
    .limit(30)
    .lean();
  const logDays = new Set(recentLogs.map((l) => l.date));
  const avgStudyHours =
    logDays.size > 0
      ? Number((recentLogs.reduce((acc, l) => acc + l.hours, 0) / Math.max(logDays.size, 1)).toFixed(2))
      : 0;

  const skippedCounts = await Task.aggregate([
    { $match: { studentId: profile.userId, status: 'Skipped' } },
    { $group: { _id: '$subjectId', count: { $sum: 1 } } },
  ]);
  const skippedMap = new Map(skippedCounts.map((s) => [String(s._id), s.count]));

  // Mark old system-generated Active recommendations as Replaced, keeping Completed history (FR-REC-07).
  await Recommendation.updateMany(
    { studentId, status: 'Active', suggestedByFacultyId: null },
    { $set: { status: 'Replaced' } }
  );

  const newRecDocs = [];
  const subjectSummaries = [];
  const attThreshold = settings.attendanceThreshold ?? 75;
  const dropThreshold = settings.dropFlagThreshold ?? 15;

  for (const subjectId of subjectIds) {
    const subj = subjectMap.get(String(subjectId));
    if (!subj) continue;

    const rec = recordMap.get(String(subjectId)) || {};
    const att = attMap.get(String(subjectId));
    const attPct = att && att.held > 0 ? Number(((att.attended / att.held) * 100).toFixed(1)) : null;

    const latestPred = await Prediction.findOne({ studentId, subjectId })
      .sort({ predictedAt: -1 })
      .lean();

    const score = computeSubjectScore(
      { internal: rec.internal, assignment: rec.assignment, previous: rec.previous },
      settings
    );
    const { status, level } = classifySubjectScore(score, settings);

    const resources = await Resource.find({ subjectId, isActive: true, level }).limit(2).lean();
    const fallbackResource = resources[0] || (await Resource.findOne({ subjectId, isActive: true }).lean());

    const subjectRecs = [];

    // RE-01: Weak subject
    if (status === 'Weak') {
      subjectRecs.push({
        ruleId: 'RE-01',
        title: fallbackResource?.title || `${subj.code} Foundations Tutorial & Daily Practice`,
        reason: `Subject score is ${score}/100 (below ${settings.atRiskMax ?? 50}). Beginner tutorial, practice questions, and daily exercise recommended.`,
        priority: 'High',
        estimatedMinutes: fallbackResource?.minutes || 40,
        level: 'Beginner',
        type: 'tutorial',
        resourceId: fallbackResource?._id || null,
      });
    } else if (status === 'Developing') {
      // RE-03
      subjectRecs.push({
        ruleId: 'RE-03',
        title: fallbackResource?.title || `${subj.code} Targeted Practice & Weekly Revision`,
        reason: `Subject score is ${score}/100 (developing). Targeted practice helps push into Strong territory.`,
        priority: 'Medium',
        estimatedMinutes: fallbackResource?.minutes || 35,
        level: 'Intermediate',
        type: 'practice',
        resourceId: fallbackResource?._id || null,
      });
    } else if (status === 'Strong') {
      // RE-04
      subjectRecs.push({
        ruleId: 'RE-04',
        title: fallbackResource?.title || `${subj.code} Advanced Challenge Set`,
        reason: `Strong score of ${score}/100. Maintain momentum with advanced problems and periodic revision.`,
        priority: 'Low',
        estimatedMinutes: Math.min(45, fallbackResource?.minutes || 30),
        level: 'Advanced',
        type: 'exercise',
        resourceId: fallbackResource?._id || null,
      });
    }

    // RE-02: Predicted At Risk
    if (latestPred && latestPred.category === 'At Risk') {
      subjectRecs.push({
        ruleId: 'RE-02',
        title: `${subj.code} Extra Support Session & Core Recap`,
        reason: `Predicted final mark is ${latestPred.predicted} (${latestPred.lower}–${latestPred.upper}), flagged At Risk.`,
        priority: 'High',
        estimatedMinutes: 45,
        level: 'Beginner',
        type: 'revision',
        resourceId: fallbackResource?._id || null,
      });
      await emitNotificationOnce({
        userId: studentId,
        type: 'at_risk',
        title: `Needs support in ${subj.code}`,
        message: `Estimated final marks in ${subj.name} are ${latestPred.predicted} (${latestPred.lower}–${latestPred.upper}). Focus on the high-priority tasks in your plan.`,
        conditionKey: `at_risk:${subj.code}:${semesterId || 'cur'}`,
      });
      // Notify assigned faculty (FR-NOT-03)
      const assigns = await FacultyAssignment.find({
        subjectId,
        classId: profile.classId,
        ...(semesterId ? { semesterId } : {}),
      }).lean();
      for (const a of assigns) {
        await emitNotificationOnce({
          userId: a.facultyId,
          type: 'faculty_alert',
          title: `Student flagged in ${subj.code}`,
          message: `Register No ${profile.registerNo} is currently predicted At Risk (${latestPred.predicted} marks) in ${subj.code}.`,
          conditionKey: `faculty_risk:${studentId}:${subj.code}:${semesterId || 'cur'}`,
        });
      }
    } else if (latestPred) {
      await resolveNotificationCondition({
        userId: studentId,
        conditionKey: `at_risk:${subj.code}:${semesterId || 'cur'}`,
      });
    }

    // RE-05: Attendance below threshold
    if (attPct !== null && attPct < attThreshold) {
      const needed = await computeClassesNeeded(att.held, att.attended, attThreshold);
      subjectRecs.push({
        ruleId: 'RE-05',
        title: `${subj.code} Attendance Recovery Plan`,
        reason: `Attendance is ${attPct}% (below ${attThreshold}%) — attend ${needed} consecutive classes to recover.`,
        priority: 'High',
        estimatedMinutes: 25,
        level,
        type: 'revision',
        resourceId: null,
      });
      await emitNotificationOnce({
        userId: studentId,
        type: 'attendance',
        title: `Attendance alert: ${subj.code}`,
        message: `Your attendance in ${subj.name} is ${attPct}%. Attend ${needed} consecutive classes to reach ${attThreshold}%.`,
        conditionKey: `attendance:${subj.code}:${semesterId || 'cur'}`,
      });
    } else if (attPct !== null && attPct >= attThreshold) {
      await resolveNotificationCondition({
        userId: studentId,
        conditionKey: `attendance:${subj.code}:${semesterId || 'cur'}`,
      });
    }

    // RE-06: Average study hours below 2/day
    if (avgStudyHours < 2 && subj === subjects[0]) {
      subjectRecs.push({
        ruleId: 'RE-06',
        title: 'Build Daily Study Routine (+30 min)',
        reason: `Recent average study time is ${avgStudyHours} hrs/day (below 2 hrs/day). Try adding one 30-minute block daily.`,
        priority: 'Medium',
        estimatedMinutes: 30,
        level: 'Beginner',
        type: 'revision',
        resourceId: null,
      });
    }

    // RE-07: Assignment score below 50
    if (typeof rec.assignment === 'number' && rec.assignment < 50) {
      subjectRecs.push({
        ruleId: 'RE-07',
        title: `${subj.code} Assignment Review & Early Start`,
        reason: `Assignment score is ${rec.assignment}/100 (below 50). Review feedback and begin the next assignment 5 days earlier.`,
        priority: 'Medium',
        estimatedMinutes: 35,
        level: 'Beginner',
        type: 'exercise',
        resourceId: null,
      });
    }

    // RE-08: Marks dropped by 15 or more
    if (
      typeof rec.internal === 'number' &&
      typeof rec.previous === 'number' &&
      rec.previous - rec.internal >= dropThreshold
    ) {
      const drop = (rec.previous - rec.internal).toFixed(1);
      subjectRecs.push({
        ruleId: 'RE-08',
        title: `${subj.code} Topic Review & Faculty Consultation`,
        reason: `Marks fell by ${drop} points from previous semester (${rec.previous} → ${rec.internal}). Schedule a brief faculty check-in.`,
        priority: 'High',
        estimatedMinutes: 40,
        level: 'Beginner',
        type: 'tutorial',
        resourceId: fallbackResource?._id || null,
      });
      await emitNotificationOnce({
        userId: studentId,
        type: 'mark_drop',
        title: `Performance drop noted in ${subj.code}`,
        message: `Internal marks dropped by ${drop} points compared with your previous semester.`,
        conditionKey: `drop:${subj.code}:${semesterId || 'cur'}`,
      });
    }

    // RE-09: Task skipped repeatedly
    if ((skippedMap.get(String(subjectId)) || 0) >= 2) {
      subjectRecs.push({
        ruleId: 'RE-09',
        title: `${subj.code} Quick 25-Minute Micro-Sprint`,
        reason: 'Recent tasks for this subject were skipped repeatedly. Switching to a shorter, bite-sized practice session.',
        priority: 'Low',
        estimatedMinutes: 25,
        level,
        type: 'video',
        resourceId: null,
      });
    }

    for (const r of subjectRecs) {
      newRecDocs.push({
        studentId,
        subjectId,
        status: 'Active',
        ...r,
      });
    }

    subjectSummaries.push({
      subjectId,
      subjectCode: subj.code,
      subjectName: subj.name,
      score: score ?? 50,
      status: status === 'Pending' ? 'Developing' : status,
      priorityRank:
        status === 'Weak' || (latestPred && latestPred.category === 'At Risk')
          ? 0
          : status === 'Developing'
          ? 1
          : 2,
    });
  }

  const createdRecs = newRecDocs.length > 0 ? await Recommendation.insertMany(newRecDocs) : [];
  const activeFacultyRecs = await Recommendation.find({
    studentId,
    status: 'Active',
    suggestedByFacultyId: { $ne: null },
  }).lean();
  const allActiveRecs = [...createdRecs.map((d) => d.toObject()), ...activeFacultyRecs];

  const { studyPlan, tasks } = await generateWeeklyStudyPlan(
    studentId,
    profile.availability,
    subjectSummaries,
    allActiveRecs
  );

  await evaluateAchievements(studentId);

  return { recommendations: allActiveRecs, studyPlan, tasks };
}

async function generateWeeklyStudyPlan(studentId, availability, subjectSummaries, activeRecs) {
  const weekStart = getMondayISO(new Date());
  const avail = availability || { mon: 2, tue: 2, wed: 2, thu: 2, fri: 2, sat: 3, sun: 2 };
  const totalAvailHours = DAY_KEYS.reduce((sum, k) => sum + Number(avail[k] || 0), 0);

  let plan = await StudyPlan.findOneAndUpdate(
    { studentId, weekStart },
    { $set: { availableHours: Number(totalAvailHours.toFixed(1)) } },
    { upsert: true, new: true }
  );

  // Preserve Completed/Skipped tasks for this week; regenerate only Pending tasks.
  const existingDone = await Task.find({
    studyPlanId: plan._id,
    status: { $in: ['Completed', 'Started', 'Skipped'] },
  }).lean();
  await Task.deleteMany({ studyPlanId: plan._id, status: 'Pending' });

  const orderedSubjects = [...subjectSummaries].sort((a, b) => {
    if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
    return a.score - b.score;
  });

  if (orderedSubjects.length === 0 || totalAvailHours <= 0) {
    const completion = existingDone.length
      ? Math.round((existingDone.filter((t) => t.status === 'Completed').length / existingDone.length) * 100)
      : 0;
    plan.completion = completion;
    await plan.save();
    return { studyPlan: plan, tasks: existingDone };
  }

  // Weight time budgets: weak ~50%, developing ~33%, strong ~17% (rescaled to categories present).
  const weak = orderedSubjects.filter((s) => s.priorityRank === 0);
  const dev = orderedSubjects.filter((s) => s.priorityRank === 1);
  const strong = orderedSubjects.filter((s) => s.priorityRank === 2);

  const rawGroupWeights = [];
  if (weak.length) rawGroupWeights.push({ items: weak, w: 0.5 });
  if (dev.length) rawGroupWeights.push({ items: dev, w: 0.33 });
  if (strong.length) rawGroupWeights.push({ items: strong, w: 0.17 });
  const weightSum = rawGroupWeights.reduce((a, g) => a + g.w, 0) || 1;

  // Build weighted round-robin queue of recommendations.
  const recsBySubject = new Map();
  for (const r of activeRecs) {
    const k = String(r.subjectId);
    if (!recsBySubject.has(k)) recsBySubject.set(k, []);
    recsBySubject.get(k).push(r);
  }

  const slotPool = [];
  for (const group of rawGroupWeights) {
    const normalizedShare = group.w / weightSum;
    const countPerGroup = Math.max(group.items.length, Math.round(normalizedShare * 12));
    for (let i = 0; i < countPerGroup; i += 1) {
      const subj = group.items[i % group.items.length];
      const candidates = recsBySubject.get(String(subj.subjectId)) || [];
      const rec = candidates.length > 0 ? candidates[i % candidates.length] : null;
      const minutes = Math.min(50, Math.max(25, Number(rec?.estimatedMinutes || 35)));
      slotPool.push({
        subjectId: subj.subjectId,
        recommendationId: rec?._id || null,
        title: rec?.title || `${subj.subjectCode} Focused Revision`,
        reason: rec?.reason || `Scheduled based on ${subj.status} status (${subj.score}/100).`,
        priority: rec?.priority || (subj.priorityRank === 0 ? 'High' : subj.priorityRank === 1 ? 'Medium' : 'Low'),
        minutes,
      });
    }
  }

  // Track already committed minutes per date so we never exceed daily availability (§7.4 rule 6).
  const usedMinutesByDate = new Map();
  for (const t of existingDone) {
    usedMinutesByDate.set(t.date, (usedMinutesByDate.get(t.date) || 0) + t.minutes);
  }

  const tasksToInsert = [];
  let cursor = 0;

  for (let dIdx = 0; dIdx < 7; dIdx += 1) {
    const dayKey = DAY_KEYS[dIdx];
    const dateISO = addDaysISO(weekStart, dIdx);
    const maxMin = Math.round(Number(avail[dayKey] || 0) * 60);
    let usedMin = usedMinutesByDate.get(dateISO) || 0;

    let attempts = 0;
    while (usedMin + 25 <= maxMin && attempts < slotPool.length) {
      const item = slotPool[cursor % slotPool.length];
      cursor += 1;
      attempts += 1;
      const sessionMin = Math.min(item.minutes, maxMin - usedMin, 50);
      if (sessionMin < 25) break;

      tasksToInsert.push({
        studyPlanId: plan._id,
        studentId,
        subjectId: item.subjectId,
        recommendationId: item.recommendationId,
        title: item.title,
        reason: item.reason,
        priority: item.priority,
        date: dateISO,
        minutes: sessionMin,
        status: 'Pending',
        isRevision: false,
      });
      usedMin += sessionMin;
    }
  }

  const createdTasks = tasksToInsert.length > 0 ? await Task.insertMany(tasksToInsert) : [];
  const allTasks = [...existingDone, ...createdTasks.map((t) => t.toObject())].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const completedCount = allTasks.filter((t) => t.status === 'Completed').length;
  plan.completion = allTasks.length > 0 ? Math.round((completedCount / allTasks.length) * 100) : 0;
  await plan.save();

  return { studyPlan: plan, tasks: allTasks };
}

async function scheduleSpacedRevisions(taskDoc) {
  const plan = await StudyPlan.findById(taskDoc.studyPlanId);
  if (!plan) return [];
  const offsets = [1, 3, 7];
  const created = [];
  for (const offset of offsets) {
    const revDate = addDaysISO(taskDoc.date, offset);
    const exists = await Task.findOne({
      studentId: taskDoc.studentId,
      subjectId: taskDoc.subjectId,
      date: revDate,
      isRevision: true,
      revisionDay: offset,
      title: `Revision (${offset}d): ${taskDoc.title}`,
    }).lean();
    if (!exists) {
      const doc = await Task.create({
        studyPlanId: taskDoc.studyPlanId,
        studentId: taskDoc.studentId,
        subjectId: taskDoc.subjectId,
        recommendationId: taskDoc.recommendationId,
        title: `Revision (${offset}d): ${taskDoc.title}`,
        reason: `Spaced repetition check ${offset} day${offset > 1 ? 's' : ''} after completion (§7.4).`,
        priority: 'Medium',
        date: revDate,
        minutes: 25,
        status: 'Pending',
        isRevision: true,
        revisionDay: offset,
      });
      created.push(doc);
    }
  }
  return created;
}

module.exports = {
  getMondayISO,
  addDaysISO,
  emitNotificationOnce,
  resolveNotificationCondition,
  evaluateAchievements,
  computeClassesNeeded,
  regenerateRecommendationsForStudent,
  generateWeeklyStudyPlan,
  scheduleSpacedRevisions,
};
