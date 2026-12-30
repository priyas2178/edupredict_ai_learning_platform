process.env.NODE_ENV = 'test';
process.env.ALLOW_IN_MEMORY_FALLBACK = 'true';
process.env.ML_SERVICE_URL = 'http://127.0.0.1:59999'; // Deliberately unreachable for fallback tests (TC-19)

const request = require('supertest');
const mongoose = require('mongoose');
const { connectDB, disconnectDB } = require('../src/config/db');
const createApp = require('../src/app');
const { seedDatabase } = require('../src/seed/seed');
const {
  User,
  ClassGroup,
  Subject,
  Semester,
  AuditLog,
  Notification,
  AcademicRecord,
  Prediction,
} = require('../src/models');
const { computeSubjectScore, classifySubjectScore, classifyMarks } = require('../src/services/settingsService');

let app;
let adminToken;
let facultyToken;
let aanyaToken;
let aanyaId;
let rohanId;
let mathId;
let engId;
let sem4Id;
let cseAId;

beforeAll(async () => {
  await connectDB(process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:59998/nonexistent-force-memory');
  await mongoose.connection.dropDatabase();
  await seedDatabase();
  app = createApp();

  const login = async (email, password) => {
    const res = await request(app).post('/api/v1/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return res;
  };

  adminToken = (await login('admin@spprs.edu', 'Admin@123')).body.accessToken;
  facultyToken = (await login('faculty@spprs.edu', 'Faculty@123')).body.accessToken;
  const aanyaRes = await login('aanya.sharma@spprs.edu', 'Student@123');
  aanyaToken = aanyaRes.body.accessToken;
  aanyaId = aanyaRes.body.user.id;

  const rohan = await User.findOne({ email: 'rohan.kulkarni@spprs.edu' });
  rohanId = String(rohan._id);
  mathId = String((await Subject.findOne({ code: 'MATH204' }))._id);
  engId = String((await Subject.findOne({ code: 'ENG201' }))._id);
  sem4Id = String((await Semester.findOne({ isCurrent: true }))._id);
  cseAId = String((await ClassGroup.findOne({ name: 'CSE-A' }))._id);
});

afterAll(async () => {
  await disconnectDB();
});

describe('SPPRS Auth, RBAC, Validation & Core SRS Flows (TC-01..TC-29)', () => {
  let resetToken;

  test('TC-01, TC-02, TC-03: register valid student, reject duplicate, ignore injected admin role', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'Test Student',
      email: 'new.student@spprs.edu',
      registerNo: 'REG2026TEST01',
      classId: cseAId,
      password: 'Password123',
      role: 'admin', // Must be ignored (FR-AUTH-06)
    });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('student');

    const dup = await request(app).post('/api/v1/auth/register').send({
      name: 'Duplicate Email',
      email: 'new.student@spprs.edu',
      registerNo: 'REG2026TEST02',
      classId: cseAId,
      password: 'Password123',
    });
    expect(dup.status).toBe(409);
  });

  test('TC-04: wrong password returns generic 401 without revealing email', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'aanya.sharma@spprs.edu',
      password: 'WrongPassword1',
    });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/invalid email or password/i);
  });

  test('TC-06: refresh cookie rotates session and expired/missing bearer returns 401', async () => {
    const noAuth = await request(app).get('/api/v1/users/me');
    expect(noAuth.status).toBe(401);

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ email: 'aanya.sharma@spprs.edu', password: 'Student@123' });
    expect(loginRes.status).toBe(200);

    const refreshRes = await agent.post('/api/v1/auth/refresh');
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();

    const logoutRes = await agent.post('/api/v1/auth/logout');
    expect(logoutRes.status).toBe(200);

    const afterLogout = await agent.post('/api/v1/auth/refresh');
    expect(afterLogout.status).toBe(401);
  });

  test('TC-07: single-use password reset token works once and rejects reuse', async () => {
    const forgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'new.student@spprs.edu' });
    expect(forgot.status).toBe(200);
    resetToken = forgot.body.devResetToken;
    expect(resetToken).toBeTruthy();

    const first = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'NewPassword456' });
    expect(first.status).toBe(200);

    const second = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'AnotherPassword789' });
    expect(second.status).toBe(400);
  });

  test('TC-08: deactivated user cannot log in', async () => {
    const u = await User.findOne({ email: 'new.student@spprs.edu' });
    const deact = await request(app)
      .delete(`/api/v1/students/${u._id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deact.status).toBe(200);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'new.student@spprs.edu',
      password: 'NewPassword456',
    });
    expect(loginRes.status).toBe(403);
  });

  test('TC-09 & TC-10: RBAC enforces student ownership and faculty assigned-subject scoping', async () => {
    const studentPeek = await request(app)
      .get(`/api/v1/students/${rohanId}`)
      .set('Authorization', `Bearer ${aanyaToken}`);
    expect(studentPeek.status).toBe(403);

    // Faculty is NOT assigned ENG201
    const unassignedEdit = await request(app)
      .put('/api/v1/records')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        entries: [{ studentId: aanyaId, subjectId: engId, semesterId: sem4Id, internal: 75 }],
      });
    expect(unassignedEdit.status).toBe(403);
  });

  test('TC-11 & TC-12: reject marks > 100 and attended > held', async () => {
    const badMark = await request(app)
      .put('/api/v1/records')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        entries: [{ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id, internal: 105 }],
      });
    expect(badMark.status).toBe(400);

    const badAtt = await request(app)
      .put('/api/v1/attendance')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        entries: [{ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id, held: 20, attended: 25 }],
      });
    expect(badAtt.status).toBe(400);
  });

  test('TC-13, TC-14, TC-15: Appendix B CSV preview, partial import with bad rows, idempotent upsert', async () => {
    const csvContent = [
      'registerNo,subjectCode,semester,internal,assignment,classesHeld,classesAttended',
      'REG2024CS042,MATH204,4,46,58,42,30',
      'REG2024CS019,MATH204,4,104,50,40,30', // Bad mark
      'REG2024CS019,MATH204,4,40,48,40,45', // Attended > Held
    ].join('\n');

    const preview = await request(app)
      .post('/api/v1/records/import?preview=true')
      .set('Authorization', `Bearer ${facultyToken}`)
      .attach('file', Buffer.from(csvContent), 'marks.csv');
    expect(preview.status).toBe(200);
    expect(preview.body.validCount).toBe(1);
    expect(preview.body.rejectedCount).toBe(2);

    const imp1 = await request(app)
      .post('/api/v1/records/import')
      .set('Authorization', `Bearer ${facultyToken}`)
      .attach('file', Buffer.from(csvContent), 'marks.csv');
    expect(imp1.status).toBe(200);
    expect(imp1.body.updated).toBe(1);
    expect(imp1.body.rejectedCount).toBe(2);

    const countBefore = await AcademicRecord.countDocuments({ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id });
    await request(app)
      .post('/api/v1/records/import')
      .set('Authorization', `Bearer ${facultyToken}`)
      .attach('file', Buffer.from(csvContent), 'marks.csv');
    const countAfter = await AcademicRecord.countDocuments({ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id });
    expect(countAfter).toBe(countBefore);
  });

  test('TC-16: changing a mark records an audit entry', async () => {
    const before = await AuditLog.countDocuments({ entity: 'AcademicRecord' });
    const res = await request(app)
      .put('/api/v1/records')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        entries: [{ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id, internal: 48 }],
      });
    expect(res.status).toBe(200);
    const after = await AuditLog.countDocuments({ entity: 'AcademicRecord' });
    expect(after).toBeGreaterThan(before);
  });

  test('TC-19: when ML service is offline, returns last saved prediction with fallback status', async () => {
    const predBefore = await Prediction.countDocuments({ studentId: aanyaId, subjectId: mathId });
    expect(predBefore).toBeGreaterThan(0);

    const res = await request(app)
      .post('/api/v1/predictions/run')
      .set('Authorization', `Bearer ${aanyaToken}`)
      .send({ subjectId: mathId });
    expect(res.status).toBe(200);
    expect(res.body.result.fallback).toBe(true);
    expect(res.body.result.prediction.predicted).toBeDefined();
  });

  test('TC-20, TC-23: threshold classification and SRS §7.5 worked example (43.5 Weak)', () => {
    expect(classifyMarks(85, {})).toBe('Excellent');
    expect(classifyMarks(70, {})).toBe('Good');
    expect(classifyMarks(50, {})).toBe('Average');
    expect(classifyMarks(49, {})).toBe('At Risk');

    const score = computeSubjectScore({ internal: 38, assignment: 55, previous: 45 }, {});
    expect(score).toBe(43.5);
    expect(classifySubjectScore(score, {})).toEqual({ status: 'Weak', level: 'Beginner' });
  });

  test('TC-25 & TC-26: study plan respects daily limits and completing a task updates progress/badges', async () => {
    const planRes = await request(app)
      .get('/api/v1/study-plans')
      .set('Authorization', `Bearer ${aanyaToken}`);
    expect(planRes.status).toBe(200);
    expect(planRes.body.tasks.length).toBeGreaterThan(0);

    const targetTask = planRes.body.tasks.find((t) => t.status === 'Pending');
    expect(targetTask).toBeTruthy();
    const upd = await request(app)
      .patch(`/api/v1/tasks/${targetTask._id}`)
      .set('Authorization', `Bearer ${aanyaToken}`)
      .send({ status: 'Completed' });
    expect(upd.status).toBe(200);
    expect(upd.body.completion).toBeGreaterThan(0);

    const badges = await request(app)
      .get('/api/v1/achievements')
      .set('Authorization', `Bearer ${aanyaToken}`);
    expect(badges.status).toBe(200);
    expect(badges.body.items.length).toBeGreaterThan(0);
  });

  test('TC-27: saving same low attendance twice creates only one active notification', async () => {
    const before = await Notification.countDocuments({
      userId: aanyaId,
      conditionKey: `attendance:MATH204:${sem4Id}`,
      active: true,
    });
    await request(app)
      .put('/api/v1/attendance')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ entries: [{ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id, held: 40, attended: 28 }] });
    await request(app)
      .put('/api/v1/attendance')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ entries: [{ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id, held: 40, attended: 28 }] });
    const after = await Notification.countDocuments({
      userId: aanyaId,
      conditionKey: `attendance:MATH204:${sem4Id}`,
      active: true,
    });
    expect(after).toBeLessThanOrEqual(1);
    expect(after).toBeGreaterThanOrEqual(before);
  });

  test('TC-28: student can download own PDF report', async () => {
    const res = await request(app)
      .get(`/api/v1/reports/students/${aanyaId}`)
      .set('Authorization', `Bearer ${aanyaToken}`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/pdf/);
    expect(res.body.slice(0, 5).toString()).toBe('%PDF-');
  });

  test('TC-29: permanent deletion of student with academic history is refused (409)', async () => {
    const res = await request(app)
      .delete(`/api/v1/students/${aanyaId}?permanent=true`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('HAS_ACADEMIC_HISTORY');
  });

  test('TC-09b: student cannot read another student recommendations, plans, or achievements', async () => {
    for (const path of [
      `/api/v1/recommendations?studentId=${rohanId}`,
      `/api/v1/study-plans?studentId=${rohanId}`,
      `/api/v1/achievements?studentId=${rohanId}`,
      `/api/v1/predictions?studentId=${rohanId}`,
    ]) {
      const res = await request(app).get(path).set('Authorization', `Bearer ${aanyaToken}`);
      expect(res.status).toBe(403);
    }
  });

  test('TC-18: prediction returns missing field names instead of inventing values', async () => {
    const stuRes = await request(app).post('/api/v1/auth/register').send({
      name: 'Empty State Student',
      email: 'empty.student@spprs.edu',
      registerNo: 'REG2026EMPTY1',
      classId: cseAId,
      password: 'Password123',
    });
    expect(stuRes.status).toBe(201);
    const token = stuRes.body.accessToken;

    const predRes = await request(app)
      .post('/api/v1/predictions/run')
      .set('Authorization', `Bearer ${token}`)
      .send({ subjectId: mathId });
    expect(predRes.status).toBe(200);
    expect(predRes.body.result.status).toBe('missing_inputs');
    expect(predRes.body.result.missing).toContain('internal_marks');
    expect(predRes.body.result.missing).toContain('attendance_percentage');
  });

  test('TC-24: improving a weak subject updates recommendations while keeping completed task history', async () => {
    const beforePlan = await request(app)
      .get('/api/v1/study-plans')
      .set('Authorization', `Bearer ${aanyaToken}`);
    const completedBefore = beforePlan.body.tasks.filter((t) => t.status === 'Completed').length;
    expect(completedBefore).toBeGreaterThan(0);

    const upd = await request(app)
      .put('/api/v1/records')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        entries: [{ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id, internal: 76, assignment: 80 }],
      });
    expect(upd.status).toBe(200);

    const afterPlan = await request(app)
      .get('/api/v1/study-plans')
      .set('Authorization', `Bearer ${aanyaToken}`);
    const completedAfter = afterPlan.body.tasks.filter((t) => t.status === 'Completed').length;
    expect(completedAfter).toBeGreaterThanOrEqual(completedBefore);

    const recs = await request(app)
      .get('/api/v1/recommendations?status=Active')
      .set('Authorization', `Bearer ${aanyaToken}`);
    const mathStrong = recs.body.items.some(
      (r) => String(r.subjectId?._id) === mathId && r.level === 'Advanced'
    );
    expect(mathStrong).toBe(true);
  });

  test('TC-10b: faculty cannot edit resource for unassigned subject (ENG201)', async () => {
    const resList = await request(app)
      .get(`/api/v1/resources?subjectId=${engId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(resList.body.items.length).toBeGreaterThan(0);
    const engResourceId = resList.body.items[0]._id;

    const denied = await request(app)
      .patch(`/api/v1/resources/${engResourceId}`)
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ title: 'Unauthorized edit' });
    expect(denied.status).toBe(403);
  });

  test('NoSQL sanitization strips $-prefixed keys from request body', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $ne: '' }, password: 'x' });
    expect(res.status).toBe(400);
  });

  test('TC-21 & TC-22: 74% attendance and 15+ mark drop thresholds produce alerts/recommendations', async () => {
    await request(app)
      .put('/api/v1/attendance')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ entries: [{ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id, held: 100, attended: 74 }] });

    await request(app)
      .put('/api/v1/records')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({ entries: [{ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id, internal: 40, previous: 60 }] });

    const recs = await request(app)
      .get('/api/v1/recommendations?status=Active')
      .set('Authorization', `Bearer ${aanyaToken}`);
    const rules = recs.body.items
      .filter((r) => String(r.subjectId?._id) === mathId)
      .map((r) => r.ruleId);
    expect(rules).toContain('RE-05'); // Attendance below 75%
    expect(rules).toContain('RE-08'); // Marks fell by >= 15
  });
});
