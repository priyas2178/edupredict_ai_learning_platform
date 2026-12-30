/* eslint-disable no-console */
/**
 * Idempotent rich dataset enrichment script for Lumina SPPRS.
 * - Preserves all existing demo logins and any user-registered accounts.
 * - Populates all 10 ML subjects, 4 faculty, 24 diverse students across all 14 departments,
 *   30 learning resources (verified stable URLs or empty string for faculty to fill),
 *   multi-semester history (Sem 1–3 finals + Sem 4 active), real FastAPI ML predictions
 *   (with historical snapshots), study logs, recommendations, tasks, badges, support notes,
 *   and audit log entries.
 */
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { DEFAULT_ACADEMIC_YEAR, DEPARTMENTS, YEARS } = require('../config/departments');
const mlClient = require('../services/mlClient');
const {
  User,
  Department,
  ClassGroup,
  Semester,
  Subject,
  StudentProfile,
  FacultyProfile,
  FacultyAssignment,
  Enrollment,
  AcademicRecord,
  Attendance,
  StudyLog,
  Prediction,
  Resource,
  Recommendation,
  StudyPlan,
  Task,
  Notification,
  SupportNote,
  AuditLog,
} = require('../models');
const {
  regenerateRecommendationsForStudent,
  scheduleSpacedRevisions,
  evaluateAchievements,
} = require('../services/recommendationService');
const { logAudit } = require('../services/auditService');

function dateOffsetISO(daysAgo) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function dateOffsetObj(daysAgo) {
  return new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
}

function clamp(v, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

async function getOrComputePrediction(features, fallbackOffset = 0) {
  try {
    const res = await mlClient.predictOne(features);
    return {
      predicted: clamp(res.predicted_marks + fallbackOffset),
      lower: clamp(res.lower_bound + fallbackOffset),
      upper: clamp(res.upper_bound + fallbackOffset),
      factors: res.factors || [],
      factorDetails: res.factor_details || [],
      modelVersion: res.model_version || 'v1.0',
      dataSource: res.data_source || 'synthetic',
    };
  } catch {
    const est = clamp(
      0.38 * features.internal_marks +
        0.22 * features.previous_semester_marks +
        0.12 * features.previous_overall_performance +
        0.11 * features.assignment_score +
        0.21 * features.attendance_percentage +
        1.75 * features.study_hours_per_day -
        11.2 +
        fallbackOffset
    );
    return {
      predicted: est,
      lower: clamp(est - 6),
      upper: clamp(est + 6),
      factors: [
        features.internal_marks < 55 ? 'Low internal marks' : 'Strong internal marks',
        features.attendance_percentage < 75 ? 'Attendance below 75%' : 'Consistent attendance',
        features.study_hours_per_day < 2 ? 'Low study hours/day' : 'Strong study hours/day',
      ],
      factorDetails: [
        { feature: 'internal_marks', label: `Internal marks (${features.internal_marks}/100)`, impact: Number(((features.internal_marks - 64) * 0.4).toFixed(1)), direction: features.internal_marks >= 64 ? 'positive' : 'negative' },
        { feature: 'attendance_percentage', label: `Attendance (${features.attendance_percentage}%)`, impact: Number(((features.attendance_percentage - 80) * 0.24).toFixed(1)), direction: features.attendance_percentage >= 80 ? 'positive' : 'negative' },
        { feature: 'study_hours_per_day', label: `Study hours/day (${features.study_hours_per_day} hrs)`, impact: Number(((features.study_hours_per_day - 2.8) * 1.8).toFixed(1)), direction: features.study_hours_per_day >= 2.8 ? 'positive' : 'negative' },
      ],
      modelVersion: 'v1.0',
      dataSource: 'synthetic',
    };
  }
}

async function main() {
  await connectDB();
  console.log('[ENRICH] Connected to MongoDB.');

  // 1. Ensure all 14 departments & 56 dept x year classes exist
  for (const d of DEPARTMENTS) {
    await Department.updateOne(
      { code: d.code },
      { $setOnInsert: { code: d.code, name: d.name, isActive: true } },
      { upsert: true }
    );
    for (const yr of YEARS) {
      await ClassGroup.updateOne(
        { name: yr, department: d.code, academicYear: DEFAULT_ACADEMIC_YEAR },
        { $setOnInsert: { name: yr, department: d.code, academicYear: DEFAULT_ACADEMIC_YEAR, isActive: true } },
        { upsert: true }
      );
    }
  }

  const cseA = await ClassGroup.findOne({ name: 'CSE-A', department: 'CSE' });
  const cseB = await ClassGroup.findOne({ name: 'CSE-B', department: 'CSE' });
  const [sem1, sem2, sem3] = await Promise.all([
    Semester.findOne({ number: 1 }),
    Semester.findOne({ number: 2 }),
    Semester.findOne({ number: 3 }),
  ]);
  let sem4 = (await Semester.findOne({ isCurrent: true })) || (await Semester.findOne({ number: 4 }));
  if (sem4 && !sem4.isCurrent) {
    await Semester.updateMany({}, { $set: { isCurrent: false } });
    sem4.isCurrent = true;
    await sem4.save();
  }

  // 2. Ensure all 10 ML-supported subjects exist
  const subjectSpecs = [
    { code: 'MATH204', name: 'Linear Algebra', credits: 4, semesterNo: 4 },
    { code: 'CS301', name: 'Data Structures', credits: 4, semesterNo: 4 },
    { code: 'CS302', name: 'Database Systems', credits: 4, semesterNo: 4 },
    { code: 'CS304', name: 'Operating Systems', credits: 4, semesterNo: 4 },
    { code: 'CS305', name: 'Computer Networks', credits: 3, semesterNo: 4 },
    { code: 'ENG201', name: 'Technical Communication', credits: 3, semesterNo: 4 },
    { code: 'CS401', name: 'Design & Analysis of Algorithms', credits: 4, semesterNo: 4 },
    { code: 'CS402', name: 'Software Engineering', credits: 3, semesterNo: 4 },
    { code: 'AI301', name: 'Machine Learning Fundamentals', credits: 4, semesterNo: 4 },
    { code: 'EC201', name: 'Digital Logic Design', credits: 3, semesterNo: 4 },
  ];
  for (const s of subjectSpecs) {
    await Subject.updateOne({ code: s.code }, { $setOnInsert: { ...s, isActive: true } }, { upsert: true });
  }
  const allSubjects = await Subject.find({ isActive: true }).lean();
  const subjByCode = new Map(allSubjects.map((s) => [s.code, s]));
  const coreCodes = ['MATH204', 'CS301', 'CS302', 'CS304', 'CS305', 'ENG201'];

  // 3. Ensure 4 faculty advisors
  const facultyHash = await bcrypt.hash('Faculty@123', env.bcryptRounds);
  const facultySpecs = [
    { name: 'Dr. Rajesh Menon', email: 'faculty@spprs.edu', employeeNo: 'EMP2024001', department: 'Mathematics & CSE' },
    { name: 'Dr. Priya Venkat', email: 'priya.venkat@spprs.edu', employeeNo: 'EMP2024002', department: 'AI & Data Science' },
    { name: 'Prof. Suresh Babu', email: 'suresh.babu@spprs.edu', employeeNo: 'EMP2024003', department: 'Electronics & Electrical' },
    { name: 'Prof. Anitha Krishnan', email: 'anitha.krishnan@spprs.edu', employeeNo: 'EMP2024004', department: 'Information Technology' },
  ];
  const facultyMap = new Map();
  for (const f of facultySpecs) {
    let user = await User.findOne({ email: f.email });
    if (!user) {
      user = await User.create({ name: f.name, email: f.email, passwordHash: facultyHash, role: 'faculty', isActive: true });
    }
    await FacultyProfile.updateOne(
      { userId: user._id },
      { $setOnInsert: { userId: user._id, employeeNo: f.employeeNo, department: f.department } },
      { upsert: true }
    );
    facultyMap.set(f.email, user);
  }
  const mainFaculty = facultyMap.get('faculty@spprs.edu');
  const priyaFaculty = facultyMap.get('priya.venkat@spprs.edu');
  const sureshFaculty = facultyMap.get('suresh.babu@spprs.edu');
  const anithaFaculty = facultyMap.get('anitha.krishnan@spprs.edu');
  const admin = await User.findOne({ role: 'admin' });

  // Faculty assignments (ensure mainFaculty teaches core subjects across CSE-A & CSE-B and year classes)
  const assignPairs = [
    [mainFaculty._id, ['MATH204', 'CS301', 'CS302', 'CS304'], [cseA._id, cseB._id]],
    [priyaFaculty._id, ['AI301', 'CS401'], [cseA._id, cseB._id]],
    [sureshFaculty._id, ['EC201', 'MATH204'], [cseB._id]],
    [anithaFaculty._id, ['CS305', 'CS402', 'ENG201'], [cseA._id, cseB._id]],
  ];
  for (const [fId, codes, cIds] of assignPairs) {
    for (const c of codes) {
      for (const cId of cIds) {
        await FacultyAssignment.updateOne(
          { facultyId: fId, subjectId: subjByCode.get(c)._id, classId: cId, semesterId: sem4._id },
          { $setOnInsert: { facultyId: fId, subjectId: subjByCode.get(c)._id, classId: cId, semesterId: sem4._id } },
          { upsert: true }
        );
      }
    }
  }

  // 4. Add rich curated Learning Resources (only real stable URLs; empty string where faculty should add link)
  const extraResources = [
    // Real stable links
    ['MATH204', 'Determinants & Orthogonality', 'Beginner', 'video', 'Essence of Linear Algebra Series', 'https://www.khanacademy.org/math/linear-algebra', 35],
    ['MATH204', 'Problem Solving', 'Beginner', 'exercise', 'Linear Algebra Practice Problem Sheet', '', 30],
    ['CS301', 'Stacks, Queues & Hashing', 'Beginner', 'exercise', 'Core Data Structures Revision Workbook', '', 25],
    ['CS301', 'Dynamic Programming', 'Advanced', 'tutorial', 'Dynamic Programming Patterns Guide', 'https://cp-algorithms.com/', 45],
    ['CS302', 'Transactions & ACID', 'Advanced', 'tutorial', 'Database Indexing & Query Execution Deep Dive', 'https://use-the-index-luke.com/', 40],
    ['CS302', 'ER Modeling & SQL Joins', 'Beginner', 'practice', 'SQL Joins & Schema Design Exercises', 'https://www.postgresqltutorial.com/', 30],
    ['CS304', 'Virtual Memory & Paging', 'Advanced', 'tutorial', 'Operating Systems: Three Easy Pieces — Memory', 'https://pages.cs.wisc.edu/~remzi/OSTEP/', 45],
    ['CS304', 'Concurrency & Locks', 'Intermediate', 'revision', 'OS Synchronization Summary Notes', '', 25],
    ['CS305', 'Routing & Subnetting', 'Beginner', 'tutorial', 'Computer Networking Top-Down Resources', 'https://gaia.cs.umass.edu/kurose_ross/', 35],
    ['CS305', 'Network Security Basics', 'Advanced', 'revision', 'Transport & Application Layer Checklist', '', 30],
    ['ENG201', 'Technical Reports', 'Beginner', 'tutorial', 'Academic & Technical Writing Fundamentals', 'https://owl.purdue.edu/owl/', 30],
    ['ENG201', 'Presentation Skills', 'Intermediate', 'practice', 'Engineering Presentation Rubric & Prompts', '', 25],
    ['CS401', 'Greedy & Divide-and-Conquer', 'Intermediate', 'practice', 'Algorithm Design Strategies Guide', 'https://cp-algorithms.com/', 40],
    ['CS401', 'Complexity & NP-Completeness', 'Advanced', 'revision', 'Asymptotic Analysis & Proof Sheet', '', 35],
    ['CS402', 'Agile & Testing Lifecycle', 'Beginner', 'tutorial', 'Software Engineering Process Notes', '', 30],
    ['CS402', 'Design Patterns', 'Intermediate', 'practice', 'SOLID & Architecture Case Studies', '', 35],
    ['AI301', 'Regression & Classification', 'Beginner', 'tutorial', 'Machine Learning Crash Course', 'https://developers.google.com/machine-learning', 40],
    ['AI301', 'Model Evaluation & Pipelines', 'Intermediate', 'practice', 'scikit-learn User Guide — Pipelines & CV', 'https://scikit-learn.org/stable/', 45],
    ['AI301', 'Ensemble Methods', 'Advanced', 'exercise', 'Random Forest & Bias-Variance Lab', 'https://scikit-learn.org/stable/', 45],
    ['EC201', 'Boolean Algebra & K-Maps', 'Beginner', 'tutorial', 'Digital Logic Simplification Worksheet', '', 30],
    ['EC201', 'Sequential Circuits', 'Intermediate', 'practice', 'Flip-Flops & FSM Design Practice', '', 35],
  ];
  for (const [code, topic, level, type, title, url, minutes] of extraResources) {
    await Resource.updateOne(
      { subjectId: subjByCode.get(code)._id, title },
      {
        $setOnInsert: {
          subjectId: subjByCode.get(code)._id,
          topic,
          level,
          type,
          title,
          url,
          minutes,
          addedBy: mainFaculty._id,
          isActive: true,
        },
      },
      { upsert: true }
    );
  }

  // 5. Seed 21 additional diverse students across all 14 departments (total 24 demo students + any user accounts)
  const studentHash = await bcrypt.hash('Student@123', env.bcryptRounds);
  const newStudentsSpec = [
    // CSE-A & CSE-B (visible to Dr. Rajesh Menon!)
    { name: 'Karthik Raj', email: 'karthik.raj@spprs.edu', reg: 'REG2024CS008', dept: 'CSE', year: '3rd Year', classObj: cseA, base: 88, att: 93, hrs: 4.1, hist: [82, 85, 87], phone: '+91 98401 11008', goal: 'Maintain 90+ average and lead capstone team' },
    { name: 'Divya Bharathi', email: 'divya.bharathi@spprs.edu', reg: 'REG2024CS014', dept: 'CSE', year: '3rd Year', classObj: cseA, base: 76, att: 86, hrs: 2.9, hist: [70, 72, 75], phone: '+91 98401 11014', goal: 'Raise Operating Systems above 80%' },
    { name: 'Vikram Aditya', email: 'vikram.aditya@spprs.edu', reg: 'REG2024CS023', dept: 'CSE', year: '3rd Year', classObj: cseA, base: 44, att: 66, hrs: 1.1, hist: [61, 58, 56], phone: '+91 98401 11023', goal: 'Recover Linear Algebra attendance above 75%' },
    { name: 'Nandhini S', email: 'nandhini.s@spprs.edu', reg: 'REG2024CS029', dept: 'CSE', year: '3rd Year', classObj: cseA, base: 63, att: 79, hrs: 2.2, hist: [58, 60, 62], phone: '+91 98401 11029', goal: 'Build consistent daily problem-solving habit' },
    { name: 'Arjun Subramanian', email: 'arjun.subramanian@spprs.edu', reg: 'REG2024CS035', dept: 'CSE', year: '3rd Year', classObj: cseB, base: 81, att: 90, hrs: 3.4, hist: [76, 78, 80], phone: '+91 98401 11035', goal: 'Score 85+ in Data Structures & ML' },
    { name: 'Sneha Iyer', email: 'sneha.iyer@spprs.edu', reg: 'REG2024CS048', dept: 'CSE', year: '3rd Year', classObj: cseB, base: 47, att: 69, hrs: 1.3, hist: [64, 62, 59], phone: '+91 98401 11048', goal: 'Meet advisor weekly and finish foundations' },
    { name: 'Pranav Joshi', email: 'pranav.joshi@spprs.edu', reg: 'REG2024CS052', dept: 'CSE', year: '3rd Year', classObj: cseB, base: 72, att: 84, hrs: 2.6, hist: [65, 68, 70], phone: '+91 98401 11052', goal: 'Stay consistent across all 6 core subjects' },
    { name: 'Harini Mohan', email: 'harini.mohan@spprs.edu', reg: 'REG2024CS061', dept: 'CSE', year: '3rd Year', classObj: cseB, base: 90, att: 96, hrs: 4.5, hist: [86, 88, 89], phone: '+91 98401 11061', goal: 'Prepare for GATE CS and research honors' },
    { name: 'Siddharth Verma', email: 'siddharth.verma@spprs.edu', reg: 'REG2024CS067', dept: 'CSE', year: '3rd Year', classObj: cseA, base: 56, att: 73, hrs: 1.7, hist: [55, 57, 54], phone: '+91 98401 11067', goal: 'Cross 75% attendance across all courses' },
    // All other 13 departments (for rich Admin analytics, directory search & pagination!)
    { name: 'Kavya Ramesh', email: 'kavya.ramesh@spprs.edu', reg: 'REG2024IT011', dept: 'IT', year: '2nd Year', base: 83, att: 91, hrs: 3.5, hist: [77, 80, 82], phone: '+91 98402 22011', goal: 'Build strong full-stack and SQL skills' },
    { name: 'Rishi Kumar', email: 'rishi.kumar@spprs.edu', reg: 'REG2024AD005', dept: 'AIDS', year: '3rd Year', base: 78, att: 87, hrs: 3.0, hist: [71, 74, 77], phone: '+91 98402 22005', goal: 'Master statistics and ML pipelines' },
    { name: 'Tanvi Deshmukh', email: 'tanvi.deshmukh@spprs.edu', reg: 'REG2024AM009', dept: 'AIML', year: '2nd Year', base: 87, att: 94, hrs: 4.0, hist: [81, 84, 86], phone: '+91 98402 22009', goal: 'Publish an undergraduate ML project' },
    { name: 'Deepak Natarajan', email: 'deepak.natarajan@spprs.edu', reg: 'REG2024EC017', dept: 'ECE', year: '3rd Year', base: 68, att: 80, hrs: 2.3, hist: [63, 66, 67], phone: '+91 98402 22017', goal: 'Improve Digital Logic and Networks' },
    { name: 'Lakshmi Narayanan', email: 'lakshmi.n@spprs.edu', reg: 'REG2024EE004', dept: 'EEE', year: '2nd Year', base: 46, att: 64, hrs: 1.0, hist: [62, 57, 52], phone: '+91 98402 22004', goal: 'Stabilize internals and attend morning labs' },
    { name: 'Manoj Prabhakar', email: 'manoj.p@spprs.edu', reg: 'REG2024ME021', dept: 'MECH', year: '4th Year', base: 71, att: 82, hrs: 2.5, hist: [66, 68, 70], phone: '+91 98402 22021', goal: 'Balance placement prep with coursework' },
    { name: 'Aishwarya S', email: 'aishwarya.s@spprs.edu', reg: 'REG2024CV007', dept: 'CIVIL', year: '1st Year', base: 79, att: 89, hrs: 3.1, hist: [74, 76, 78], phone: '+91 98402 22007', goal: 'Keep steady momentum from first year' },
    { name: 'Gautam Pillai', email: 'gautam.pillai@spprs.edu', reg: 'REG2024CB012', dept: 'CSBS', year: '3rd Year', base: 85, att: 92, hrs: 3.7, hist: [79, 82, 84], phone: '+91 98402 22012', goal: 'Excel in DB systems and analytics' },
    { name: 'Zoya Khan', email: 'zoya.khan@spprs.edu', reg: 'REG2024CY003', dept: 'CYBER', year: '2nd Year', base: 74, att: 85, hrs: 2.8, hist: [68, 70, 73], phone: '+91 98402 22003', goal: 'Focus on Networks and OS internals' },
    { name: 'Varun Sundar', email: 'varun.sundar@spprs.edu', reg: 'REG2024CD006', dept: 'CSD', year: '2nd Year', base: 61, att: 76, hrs: 2.0, hist: [57, 59, 60], phone: '+91 98402 22006', goal: 'Reach 75+ across all core modules' },
    { name: 'Swathi Balaji', email: 'swathi.balaji@spprs.edu', reg: 'REG2024BT010', dept: 'BIOTECH', year: '3rd Year', base: 88, att: 95, hrs: 4.2, hist: [83, 86, 87], phone: '+91 98402 22010', goal: 'Maintain Dean list standing' },
    { name: 'Nikhil Thomas', email: 'nikhil.thomas@spprs.edu', reg: 'REG2024CH002', dept: 'CHEM', year: '4th Year', base: 53, att: 71, hrs: 1.5, hist: [60, 58, 55], phone: '+91 98402 22002', goal: 'Recover weak modules before finals' },
    { name: 'Raghavendra K', email: 'raghavendra.k@spprs.edu', reg: 'REG2024AU015', dept: 'AUTO', year: '1st Year', base: 66, att: 81, hrs: 2.4, hist: [62, 64, 65], phone: '+91 98402 22015', goal: 'Build strong math foundation early' },
  ];

  const subjectOffsets = { MATH204: -8, CS301: 6, CS302: 2, CS304: -3, CS305: 0, ENG201: 7 };
  let createdStudents = 0;

  for (let i = 0; i < newStudentsSpec.length; i += 1) {
    const spec = newStudentsSpec[i];
    const existing = await User.findOne({ email: spec.email });
    if (existing) continue;

    const classDoc =
      spec.classObj || (await ClassGroup.findOne({ department: spec.dept, name: spec.year })) || cseA;

    const user = await User.create({
      name: spec.name,
      email: spec.email,
      passwordHash: studentHash,
      role: 'student',
      isActive: true,
    });
    await StudentProfile.create({
      userId: user._id,
      registerNo: spec.reg,
      department: spec.dept,
      year: spec.year,
      classId: classDoc._id,
      phone: spec.phone,
      studyGoal: spec.goal,
      entrancePercentage: spec.hist[0],
      availability: { mon: 2, tue: 2, wed: 2, thu: 2, fri: 2, sat: 3, sun: 2 },
    });

    // Historical Sem 1–3 records for rich semester comparison charts
    for (const [semDoc, avg] of [[sem1, spec.hist[0]], [sem2, spec.hist[1]], [sem3, spec.hist[2]]]) {
      for (const hCode of ['MATH204', 'CS301', 'CS302']) {
        const off = subjectOffsets[hCode] || 0;
        const val = clamp(avg + Math.round(off * 0.5));
        await AcademicRecord.updateOne(
          { studentId: user._id, subjectId: subjByCode.get(hCode)._id, semesterId: semDoc._id },
          {
            $setOnInsert: {
              internal: val,
              assignment: clamp(val + 4),
              previous: clamp(val - 3),
              final: val,
              updatedBy: mainFaculty._id,
            },
          },
          { upsert: true }
        );
      }
    }

    // Sem 4 enrollments, marks, attendance, live ML predictions
    for (const code of coreCodes) {
      const subj = subjByCode.get(code);
      const off = subjectOffsets[code] || 0;
      const jitter = ((i * 7 + code.charCodeAt(2)) % 7) - 3;
      const internal = clamp(spec.base + off + jitter);
      const assignment = clamp(internal + 5 + (i % 4));
      const previous = clamp(spec.hist[2] + Math.round(off * 0.6));
      const held = code === 'ENG201' ? 30 : 40;
      const attPctTarget = clamp(spec.att + (code === 'MATH204' && spec.att < 78 ? -5 : (i % 3) - 1), 45, 98);
      const attended = Math.min(held, Math.max(10, Math.round((held * attPctTarget) / 100)));
      const attPct = Number(((attended / held) * 100).toFixed(1));

      await Enrollment.updateOne(
        { studentId: user._id, subjectId: subj._id, semesterId: sem4._id },
        { $setOnInsert: { studentId: user._id, subjectId: subj._id, semesterId: sem4._id } },
        { upsert: true }
      );
      await AcademicRecord.updateOne(
        { studentId: user._id, subjectId: subj._id, semesterId: sem4._id },
        { $setOnInsert: { internal, assignment, previous, updatedBy: mainFaculty._id } },
        { upsert: true }
      );
      await Attendance.updateOne(
        { studentId: user._id, subjectId: subj._id, semesterId: sem4._id },
        { $setOnInsert: { held, attended, updatedBy: mainFaculty._id } },
        { upsert: true }
      );

      const features = {
        previous_semester_marks: previous,
        previous_overall_performance: spec.hist[2],
        internal_marks: internal,
        assignment_score: assignment,
        attendance_percentage: attPct,
        study_hours_per_day: spec.hrs,
        subject_code: code,
      };
      const predOut = await getOrComputePrediction(features, 0);
      const cat = predOut.predicted >= 85 ? 'Excellent' : predOut.predicted >= 70 ? 'Good' : predOut.predicted >= 50 ? 'Average' : 'At Risk';
      const reasons = [];
      if (cat === 'At Risk') reasons.push('Predicted marks below 50');
      if (attPct < 75) reasons.push('Attendance below 75%');
      if (previous - internal >= 15) reasons.push(`Marks dropped by ${previous - internal} points`);

      await Prediction.create({
        studentId: user._id,
        subjectId: subj._id,
        semesterId: sem4._id,
        inputs: features,
        predicted: predOut.predicted,
        lower: predOut.lower,
        upper: predOut.upper,
        category: cat,
        needsSupport: reasons.length > 0,
        supportReasons: reasons,
        factors: predOut.factors,
        factorDetails: predOut.factorDetails,
        modelVersion: predOut.modelVersion,
        dataSource: predOut.dataSource,
        status: 'fresh',
        predictedAt: dateOffsetObj(0),
      });
    }

    // Recent study logs (7 days for strong/good students, sparser for at-risk)
    const logDays = spec.base >= 70 ? [0, 1, 2, 3, 4, 5, 6] : spec.base >= 55 ? [0, 1, 3, 5] : [1, 4];
    for (const d of logDays) {
      await StudyLog.create({
        studentId: user._id,
        subjectId: subjByCode.get(d % 2 === 0 ? 'CS301' : 'MATH204')._id,
        date: dateOffsetISO(d),
        hours: Number(Math.max(0.5, spec.hrs + ((d % 3) - 1) * 0.3).toFixed(1)),
        notes: d % 2 === 0 ? 'Solved practice problems and reviewed notes' : 'Revised core concepts & class examples',
      });
    }

    await regenerateRecommendationsForStudent(user._id, sem4._id);
    await evaluateAchievements(user._id);

    // Add realistic staff advisor notes for students needing support
    if (spec.base < 55 || spec.att < 75) {
      await SupportNote.create({
        studentId: user._id,
        authorId: mainFaculty._id,
        note: `Scheduled check-in for ${spec.name} (${spec.reg}) regarding attendance recovery (${spec.att}%) and targeted practice.`,
        suggestedTaskTitle: 'Complete Core Foundations Worksheet',
      });
    }
    createdStudents += 1;
  }

  // 6. Enrich Aanya, Rohan, and Meera with multi-date Prediction History, extra Sem 1–3 history,
  //    more study logs (7-day streak!), completed tasks + spaced revisions, and badges!
  const aanya = await User.findOne({ email: 'aanya.sharma@spprs.edu' });
  const rohan = await User.findOne({ email: 'rohan.kulkarni@spprs.edu' });
  const meera = await User.findOne({ email: 'meera.nair@spprs.edu' });

  for (const [stu, histBase, hrs] of [[aanya, [68, 72, 75], 2.2], [rohan, [54, 56, 58], 1.2], [meera, [81, 84, 86], 3.8]]) {
    if (!stu) continue;
    // Ensure all 3 core historical subjects in Sem 1–3
    for (const [semDoc, avg] of [[sem1, histBase[0]], [sem2, histBase[1]], [sem3, histBase[2]]]) {
      for (const hCode of ['MATH204', 'CS302', 'CS304']) {
        const val = clamp(avg + Math.round((subjectOffsets[hCode] || 0) * 0.4));
        await AcademicRecord.updateOne(
          { studentId: stu._id, subjectId: subjByCode.get(hCode)._id, semesterId: semDoc._id },
          { $setOnInsert: { internal: val, assignment: clamp(val + 3), previous: clamp(val - 2), final: val, updatedBy: mainFaculty._id } },
          { upsert: true }
        );
      }
    }

    // Add 2 earlier prediction history snapshots per subject if only <= 1 exists
    for (const code of coreCodes) {
      const subj = subjByCode.get(code);
      const count = await Prediction.countDocuments({ studentId: stu._id, subjectId: subj._id });
      if (count <= 1) {
        const latest = await Prediction.findOne({ studentId: stu._id, subjectId: subj._id }).sort({ predictedAt: -1 }).lean();
        if (latest) {
          for (const [daysAgo, delta] of [[28, -4], [14, -2]]) {
            const pVal = clamp(latest.predicted + delta);
            await Prediction.create({
              studentId: stu._id,
              subjectId: subj._id,
              semesterId: sem4._id,
              inputs: {
                ...latest.inputs,
                internal_marks: clamp((latest.inputs.internal_marks ?? 60) + delta),
              },
              predicted: pVal,
              lower: clamp(pVal - 6),
              upper: clamp(pVal + 6),
              category: pVal >= 85 ? 'Excellent' : pVal >= 70 ? 'Good' : pVal >= 50 ? 'Average' : 'At Risk',
              needsSupport: pVal < 50 || (latest.inputs.attendance_percentage ?? 80) < 75,
              supportReasons: pVal < 50 ? ['Predicted marks below 50'] : [],
              factors: latest.factors,
              factorDetails: latest.factorDetails,
              modelVersion: 'v1.0',
              dataSource: 'synthetic',
              status: 'fresh',
              predictedAt: dateOffsetObj(daysAgo),
            });
          }
        }
      }
    }

    // Ensure 10 recent study log entries for Aanya/Meera so 7-day streak badge unlocks
    const existingLogs = await StudyLog.countDocuments({ studentId: stu._id });
    if (existingLogs < 8) {
      for (const d of [6, 7, 8, 9, 10]) {
        const dateISO = dateOffsetISO(d);
        const dup = await StudyLog.findOne({ studentId: stu._id, date: dateISO });
        if (!dup) {
          await StudyLog.create({
            studentId: stu._id,
            subjectId: subjByCode.get(d % 2 === 0 ? 'CS302' : 'CS304')._id,
            date: dateISO,
            hours: hrs,
            notes: 'Focused revision & practice exercises',
          });
        }
      }
    }

    // Complete 2 tasks + mark 1 started on active plan so Completion %, Completed History, and Spaced Revisions show real data!
    const plan = await StudyPlan.findOne({ studentId: stu._id }).sort({ weekStart: -1 });
    if (plan) {
      const doneCount = await Task.countDocuments({ studyPlanId: plan._id, status: 'Completed' });
      if (doneCount === 0) {
        const pending = await Task.find({ studyPlanId: plan._id, status: 'Pending' }).sort({ date: 1 }).limit(3);
        for (let k = 0; k < Math.min(2, pending.length); k += 1) {
          pending[k].status = 'Completed';
          await pending[k].save();
          if (pending[k].recommendationId) {
            await Recommendation.updateOne({ _id: pending[k].recommendationId }, { $set: { status: 'Completed' } });
          }
          await scheduleSpacedRevisions(pending[k]);
        }
        if (pending[2]) {
          pending[2].status = 'Started';
          await pending[2].save();
        }
        const totalTasks = await Task.countDocuments({ studyPlanId: plan._id });
        const nowDone = await Task.countDocuments({ studyPlanId: plan._id, status: 'Completed' });
        plan.completion = totalTasks > 0 ? Math.round((nowDone / totalTasks) * 100) : 0;
        await plan.save();
      }
    }

    await evaluateAchievements(stu._id);
  }

  // 7. Add realistic Audit Log trail entries (idempotent check)
  const auditExisting = await AuditLog.countDocuments({ action: 'UPDATE_MARKS' });
  if (auditExisting < 3 && admin && aanya && rohan) {
    await logAudit({
      actorId: mainFaculty._id,
      action: 'UPDATE_MARKS',
      entity: 'AcademicRecord',
      entityId: `${aanya._id}:MATH204`,
      oldValue: { internal: 40, assignment: 50 },
      newValue: { internal: 44, assignment: 55 },
      meta: { note: 'Updated after Mid-Semester Re-evaluation' },
    });
    await logAudit({
      actorId: mainFaculty._id,
      action: 'UPDATE_ATTENDANCE',
      entity: 'Attendance',
      entityId: `${rohan._id}:MATH204`,
      oldValue: { held: 36, attended: 22 },
      newValue: { held: 40, attended: 25 },
      meta: { note: 'Weekly attendance sync' },
    });
    await logAudit({
      actorId: admin._id,
      action: 'ENRICH_DATABASE',
      entity: 'System',
      newValue: { addedStudents: createdStudents, totalSubjects: allSubjects.length, totalFaculty: facultySpecs.length },
    });
  }

  const summary = {
    addedStudents: createdStudents,
    totals: {
      departments: await Department.countDocuments(),
      classes: await ClassGroup.countDocuments(),
      subjects: await Subject.countDocuments(),
      faculty: await User.countDocuments({ role: 'faculty' }),
      students: await User.countDocuments({ role: 'student' }),
      records: await AcademicRecord.countDocuments(),
      attendance: await Attendance.countDocuments(),
      studyLogs: await StudyLog.countDocuments(),
      predictions: await Prediction.countDocuments(),
      resources: await Resource.countDocuments(),
      recommendations: await Recommendation.countDocuments(),
      tasks: await Task.countDocuments(),
      notifications: await Notification.countDocuments(),
      supportNotes: await SupportNote.countDocuments(),
      auditLogs: await AuditLog.countDocuments(),
    },
  };
  console.log('[ENRICH] Complete:', JSON.stringify(summary, null, 2));
  await disconnectDB();
}

main().catch((err) => {
  console.error('[ENRICH] Error:', err);
  process.exit(1);
});
