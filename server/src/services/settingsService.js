const { Setting } = require('../models');

async function getSettings() {
  let doc = await Setting.findOne({ key: 'global' }).lean();
  if (!doc) {
    const created = await Setting.create({ key: 'global' });
    doc = created.toObject();
  }
  return doc;
}

function classifyMarks(marks, settings) {
  const exc = settings?.excellentMin ?? 85;
  const good = settings?.goodMin ?? 70;
  const risk = settings?.atRiskMax ?? 50;
  if (marks >= exc) return 'Excellent';
  if (marks >= good) return 'Good';
  if (marks >= risk) return 'Average';
  return 'At Risk';
}

function computeSubjectScore({ internal, assignment, previous }, settings) {
  const w = settings?.scoreWeights || { internal: 0.5, assignment: 0.2, previous: 0.3 };
  const parts = [];
  if (typeof internal === 'number' && Number.isFinite(internal)) {
    parts.push({ value: internal, weight: w.internal ?? 0.5 });
  }
  if (typeof assignment === 'number' && Number.isFinite(assignment)) {
    parts.push({ value: assignment, weight: w.assignment ?? 0.2 });
  }
  if (typeof previous === 'number' && Number.isFinite(previous)) {
    parts.push({ value: previous, weight: w.previous ?? 0.3 });
  }
  if (parts.length === 0) return null;
  const weightSum = parts.reduce((acc, p) => acc + p.weight, 0) || 1;
  const score = parts.reduce((acc, p) => acc + p.value * (p.weight / weightSum), 0);
  return Number(score.toFixed(1));
}

function classifySubjectScore(score, settings) {
  if (score === null || score === undefined) return { status: 'Pending', level: 'Beginner' };
  const risk = settings?.atRiskMax ?? 50;
  const good = settings?.goodMin ?? 70;
  if (score < risk) return { status: 'Weak', level: 'Beginner' };
  if (score < good) return { status: 'Developing', level: 'Intermediate' };
  return { status: 'Strong', level: 'Advanced' };
}

module.exports = {
  getSettings,
  classifyMarks,
  computeSubjectScore,
  classifySubjectScore,
};
