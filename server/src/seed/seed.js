const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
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
  Setting,
  SupportNote,
} = require('../models');
const { regenerateRecommendationsForStudent, evaluateAchievements } = require('../services/recommendationService');
const { logAudit } = require('../services/auditService');
const { DEFAULT_ACADEMIC_YEAR, DEPARTMENTS, YEARS } = require('../config/departments');

function dateOffsetISO(daysAgo) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

async function seedDatabase() {
  const existingAdmin = await User.findOne({ email: 'admin@spprs.edu' });
  if (existingAdmin) {
    return { alreadySeeded: true };
  }

  await Setting.findOneAndUpdate({ key: 'global' }, { $setOnInsert: { key: 'global' } }, { upsert: true });

  // Departments (all 14 engineering & technology departments)
  for (const dept of DEPARTMENTS) {
    await Department.updateOne(
      { code: dept.code },
      { $setOnInsert: { code: dept.code, name: dept.name, isActive: true } },
      { upsert: true }
    );
  }

  // Year-wise classes for every department (1st Year - 4th Year)
  for (const dept of DEPARTMENTS) {
    for (const year of YEARS) {
      await ClassGroup.updateOne(
        { name: year, department: dept.code, academicYear: DEFAULT_ACADEMIC_YEAR },
        {
          $setOnInsert: {
            name: year,
            department: dept.code,
            academicYear: DEFAULT_ACADEMIC_YEAR,
            isActive: true,
          },
        },
        { upsert: true }
      );
    }
  }

  // Section classes used by seeded demo accounts & existing tests
  const cseA = await ClassGroup.create({ name: 'CSE-A', department: 'CSE', academicYear: DEFAULT_ACADEMIC_YEAR });
  const cseB = await ClassGroup.create({ name: 'CSE-B', department: 'CSE', academicYear: DEFAULT_ACADEMIC_YEAR });

  // Semesters
  const sem1 = await Semester.create({
    number: 1,
    academicYear: '2024-25',
    startDate: new Date('2024-08-01'),
    endDate: new Date('2024-12-15'),
    isCurrent: false,
  });
  const sem2 = await Semester.create({
    number: 2,
    academicYear: '2024-25',
    startDate: new Date('2025-01-10'),
    endDate: new Date('2025-05-20'),
    isCurrent: false,
  });
  const sem3 = await Semester.create({
    number: 3,
    academicYear: '2025-26',
    startDate: new Date('2025-08-01'),
    endDate: new Date('2025-12-15'),
    isCurrent: false,
  });
  const sem4 = await Semester.create({
    number: 4,
    academicYear: '2026-27',
    startDate: new Date('2026-08-01'),
    endDate: new Date('2026-12-30'),
    isCurrent: true,
  });

  // Subjects (matching ML training subject codes!)
  const subjects = await Subject.insertMany([
    { code: 'MATH204', name: 'Linear Algebra', credits: 4, semesterNo: 4 },
    { code: 'CS301', name: 'Data Structures', credits: 4, semesterNo: 4 },
    { code: 'CS302', name: 'Database Systems', credits: 4, semesterNo: 4 },
    { code: 'CS304', name: 'Operating Systems', credits: 4, semesterNo: 4 },
    { code: 'CS305', name: 'Computer Networks', credits: 3, semesterNo: 4 },
    { code: 'ENG201', name: 'Technical Communication', credits: 3, semesterNo: 4 },
  ]);
  const subjByCode = new Map(subjects.map((s) => [s.code, s]));

  // Users
  const adminHash = await bcrypt.hash('Admin@123', env.bcryptRounds);
  const facultyHash = await bcrypt.hash('Faculty@123', env.bcryptRounds);
  const studentHash = await bcrypt.hash('Student@123', env.bcryptRounds);

  const admin = await User.create({
    name: 'Dr. K. Rao',
    email: 'admin@spprs.edu',
    passwordHash: adminHash,
    role: 'admin',
  });

  const faculty = await User.create({
    name: 'Dr. Rajesh Menon',
    email: 'faculty@spprs.edu',
    passwordHash: facultyHash,
    role: 'faculty',
  });
  await FacultyProfile.create({
    userId: faculty._id,
    employeeNo: 'EMP2024001',
    department: 'Mathematics & CSE',
  });

  // Assign faculty to core subjects across CSE-A & CSE-B
  for (const code of ['MATH204', 'CS301', 'CS302', 'CS304']) {
    for (const cls of [cseA, cseB]) {
      await FacultyAssignment.create({
        facultyId: faculty._id,
        subjectId: subjByCode.get(code)._id,
        classId: cls._id,
        semesterId: sem4._id,
      });
    }
  }

  // Learning resources across levels
  const resourceSeed = [
    ['MATH204', 'Eigenvalues & Eigenvectors', 'Beginner', 'tutorial', 'Eigenvalues & Matrix Diagonalization Guide', 'https://www.khanacademy.org/math/linear-algebra', 40],
    ['MATH204', 'Matrix Rank', 'Intermediate', 'practice', 'Matrix Rank & Vector Space Practice Set', 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/', 35],
    ['MATH204', 'SVD Applications', 'Advanced', 'exercise', 'Singular Value Decomposition Challenge', 'https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/', 45],
    ['CS301', 'Graphs & DP', 'Advanced', 'exercise', 'Graph DP & Shortest Path Challenge Set', 'https://cp-algorithms.com/', 35],
    ['CS301', 'Trees', 'Intermediate', 'practice', 'Binary Trees & Traversals Practice', 'https://visualgo.net/en', 30],
    ['CS301', 'Arrays', 'Beginner', 'tutorial', 'Core Data Structures Visual Primer', 'https://visualgo.net/en', 35],
    ['CS302', 'Indexing & B+ Trees', 'Intermediate', 'practice', 'Query Optimization & B+ Trees Lab', 'https://use-the-index-luke.com/', 30],
    ['CS302', 'Normalization', 'Beginner', 'tutorial', 'SQL Normalization Step-by-Step', 'https://www.postgresqltutorial.com/', 35],
    ['CS304', 'Deadlocks', 'Intermediate', 'practice', 'Banker’s Algorithm & Deadlock Flashcards', 'https://pages.cs.wisc.edu/~remzi/OSTEP/', 30],
    ['CS304', 'Scheduling', 'Beginner', 'tutorial', 'CPU Scheduling Visual Walkthrough', 'https://pages.cs.wisc.edu/~remzi/OSTEP/', 40],
    ['CS305', 'TCP/IP', 'Intermediate', 'practice', 'TCP Handshake & Congestion Control Lab', 'https://gaia.cs.umass.edu/kurose_ross/', 30],
    ['ENG201', 'Technical Writing', 'Advanced', 'revision', 'Concise Technical Report Checklist', 'https://owl.purdue.edu/owl/', 25],
  ];
  await Resource.insertMany(
    resourceSeed.map(([code, topic, level, type, title, url, minutes]) => ({
      subjectId: subjByCode.get(code)._id,
      topic,
      level,
      type,
      title,
      url,
      minutes,
      addedBy: faculty._id,
    }))
  );

  // Students
  const studentsSpec = [
    {
      name: 'Aanya Sharma',
      email: 'aanya.sharma@spprs.edu',
      registerNo: 'REG2024CS042',
      classDoc: cseA,
      marks: {
        MATH204: { internal: 44, assignment: 55, previous: 62, held: 40, attended: 28, pred: 48, lower: 42, upper: 54 },
        CS301: { internal: 88, assignment: 92, previous: 86, held: 40, attended: 37, pred: 89, lower: 83, upper: 95 },
        CS302: { internal: 78, assignment: 84, previous: 79, held: 40, attended: 35, pred: 81, lower: 75, upper: 87 },
        CS304: { internal: 64, assignment: 70, previous: 62, held: 40, attended: 32, pred: 67, lower: 61, upper: 73 },
        CS305: { internal: 74, assignment: 80, previous: 72, held: 38, attended: 34, pred: 76, lower: 70, upper: 82 },
        ENG201: { internal: 84, assignment: 88, previous: 82, held: 30, attended: 28, pred: 85, lower: 79, upper: 91 },
      },
      hist: [68, 72, 75],
    },
    {
      name: 'Rohan Kulkarni',
      email: 'rohan.kulkarni@spprs.edu',
      registerNo: 'REG2024CS019',
      classDoc: cseA,
      marks: {
        MATH204: { internal: 36, assignment: 42, previous: 52, held: 40, attended: 25, pred: 39, lower: 33, upper: 45 },
        CS301: { internal: 58, assignment: 64, previous: 60, held: 40, attended: 30, pred: 61, lower: 55, upper: 67 },
        CS302: { internal: 52, assignment: 55, previous: 56, held: 40, attended: 29, pred: 54, lower: 48, upper: 60 },
        CS304: { internal: 49, assignment: 52, previous: 55, held: 40, attended: 28, pred: 51, lower: 45, upper: 57 },
        CS305: { internal: 60, assignment: 62, previous: 58, held: 38, attended: 31, pred: 62, lower: 56, upper: 68 },
        ENG201: { internal: 68, assignment: 70, previous: 66, held: 30, attended: 24, pred: 69, lower: 63, upper: 75 },
      },
      hist: [54, 56, 58],
    },
    {
      name: 'Meera Nair',
      email: 'meera.nair@spprs.edu',
      registerNo: 'REG2024CS057',
      classDoc: cseB,
      marks: {
        MATH204: { internal: 82, assignment: 86, previous: 80, held: 40, attended: 38, pred: 84, lower: 78, upper: 90 },
        CS301: { internal: 91, assignment: 95, previous: 90, held: 40, attended: 39, pred: 92, lower: 86, upper: 98 },
        CS302: { internal: 86, assignment: 89, previous: 85, held: 40, attended: 37, pred: 88, lower: 82, upper: 94 },
        CS304: { internal: 84, assignment: 88, previous: 82, held: 40, attended: 36, pred: 86, lower: 80, upper: 92 },
        CS305: { internal: 80, assignment: 84, previous: 78, held: 38, attended: 35, pred: 82, lower: 76, upper: 88 },
        ENG201: { internal: 90, assignment: 92, previous: 88, held: 30, attended: 29, pred: 91, lower: 85, upper: 97 },
      },
      hist: [81, 84, 86],
    },
  ];

  const createdStudents = [];
  for (const spec of studentsSpec) {
    const stu = await User.create({
      name: spec.name,
      email: spec.email,
      passwordHash: studentHash,
      role: 'student',
    });
    await StudentProfile.create({
      userId: stu._id,
      registerNo: spec.registerNo,
      classId: spec.classDoc._id,
      phone: '+91 98765 43210',
      studyGoal: 'Reach 80+ credit-weighted average this semester',
      entrancePercentage: spec.hist[0],
      availability: { mon: 2, tue: 2, wed: 2, thu: 2, fri: 2, sat: 3, sun: 2 },
    });

    // Previous semesters 1-3 trend records (using MATH204 & CS301 for history)
    for (const [semDoc, avg] of [[sem1, spec.hist[0]], [sem2, spec.hist[1]], [sem3, spec.hist[2]]]) {
      await AcademicRecord.create({
        studentId: stu._id,
        subjectId: subjByCode.get('CS301')._id,
        semesterId: semDoc._id,
        internal: avg,
        assignment: Math.min(100, avg + 3),
        previous: Math.max(0, avg - 2),
        final: avg,
        updatedBy: faculty._id,
      });
    }

    // Current semester enrollments, marks, attendance, predictions
    for (const subj of subjects) {
      const m = spec.marks[subj.code];
      await Enrollment.create({ studentId: stu._id, subjectId: subj._id, semesterId: sem4._id });
      await AcademicRecord.create({
        studentId: stu._id,
        subjectId: subj._id,
        semesterId: sem4._id,
        internal: m.internal,
        assignment: m.assignment,
        previous: m.previous,
        updatedBy: faculty._id,
      });
      await Attendance.create({
        studentId: stu._id,
        subjectId: subj._id,
        semesterId: sem4._id,
        held: m.held,
        attended: m.attended,
        updatedBy: faculty._id,
      });

      const attPct = Number(((m.attended / m.held) * 100).toFixed(1));
      const cat = m.pred >= 85 ? 'Excellent' : m.pred >= 70 ? 'Good' : m.pred >= 50 ? 'Average' : 'At Risk';
      const reasons = [];
      if (cat === 'At Risk') reasons.push('Predicted marks below 50');
      if (attPct < 75) reasons.push('Attendance below 75%');
      if (m.previous - m.internal >= 15) reasons.push(`Marks dropped by ${m.previous - m.internal} points`);

      await Prediction.create({
        studentId: stu._id,
        subjectId: subj._id,
        semesterId: sem4._id,
        inputs: {
          previous_semester_marks: m.previous,
          previous_overall_performance: spec.hist[2],
          internal_marks: m.internal,
          assignment_score: m.assignment,
          attendance_percentage: attPct,
          study_hours_per_day: spec.registerNo === 'REG2024CS042' ? 2.1 : spec.registerNo === 'REG2024CS019' ? 1.2 : 3.8,
          subject_code: subj.code,
        },
        predicted: m.pred,
        lower: m.lower,
        upper: m.upper,
        category: cat,
        needsSupport: reasons.length > 0,
        supportReasons: reasons,
        factors: [
          m.internal < 55 ? 'Low internal marks' : 'Strong internal marks',
          attPct < 75 ? 'Attendance below 75%' : 'Strong attendance',
          m.assignment >= 65 ? 'Strong assignment score' : 'Low assignment score',
        ],
        factorDetails: [
          { feature: 'internal_marks', label: `Internal marks (${m.internal}/100)`, impact: Number(((m.internal - 63.75) * 0.41).toFixed(1)), direction: m.internal >= 64 ? 'positive' : 'negative' },
          { feature: 'attendance_percentage', label: `Attendance (${attPct}%)`, impact: Number(((attPct - 80.5) * 0.24).toFixed(1)), direction: attPct >= 80.5 ? 'positive' : 'negative' },
          { feature: 'assignment_score', label: `Assignment score (${m.assignment}/100)`, impact: Number(((m.assignment - 57.8) * 0.14).toFixed(1)), direction: m.assignment >= 58 ? 'positive' : 'negative' },
        ],
        modelVersion: 'v1.0',
        dataSource: 'synthetic',
        status: 'fresh',
        predictedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      });
    }

    // Recent study logs for streaks
    const days = spec.registerNo === 'REG2024CS042' ? [0, 1, 2, 3, 4, 5] : spec.registerNo === 'REG2024CS057' ? [0, 1, 2, 3] : [0, 2];
    for (const d of days) {
      await StudyLog.create({
        studentId: stu._id,
        subjectId: subjByCode.get(d % 2 === 0 ? 'MATH204' : 'CS301')._id,
        date: dateOffsetISO(d),
        hours: spec.registerNo === 'REG2024CS057' ? 3.5 : spec.registerNo === 'REG2024CS042' ? 2.2 : 1.0,
        notes: 'Guided problem-solving session',
      });
    }

    await regenerateRecommendationsForStudent(stu._id, sem4._id);
    await evaluateAchievements(stu._id);
    createdStudents.push(stu);
  }

  // Faculty private note for Rohan
  await SupportNote.create({
    studentId: createdStudents[1]._id,
    authorId: faculty._id,
    note: 'Scheduled 1:1 Linear Algebra office hours this Friday to review matrix rank and attendance plan.',
    suggestedTaskTitle: 'Complete Eigenvalues Worksheet #2',
  });

  await logAudit({
    actorId: admin._id,
    action: 'SEED_DATABASE',
    entity: 'System',
    newValue: { students: 3, faculty: 1, subjects: subjects.length, model: 'v1.0 (synthetic)' },
  });

  return {
    alreadySeeded: false,
    demoAccounts: {
      admin: 'admin@spprs.edu / Admin@123',
      faculty: 'faculty@spprs.edu / Faculty@123',
      student: 'aanya.sharma@spprs.edu / Student@123',
    },
  };
}

if (require.main === module) {
  (async () => {
    await connectDB();
    const res = await seedDatabase();
    console.log(JSON.stringify(res, null, 2));
    await disconnectDB();
    process.exit(0);
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { seedDatabase };
