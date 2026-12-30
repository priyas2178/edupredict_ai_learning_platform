/**
 * End-to-End Integration Test:
 * Faculty enters marks -> Live ML prediction updates -> Student sees updated prediction & new recommendations.
 *
 * Usage:
 *   Start Python ML service on 127.0.0.1:8000 (or set ML_SERVICE_URL env var),
 *   then run: npx jest tests/e2e.test.js --runInBand --forceExit
 */
process.env.NODE_ENV = 'test';
process.env.ALLOW_IN_MEMORY_FALLBACK = 'true';

const request = require('supertest');
const mongoose = require('mongoose');
const axios = require('axios');
const { connectDB, disconnectDB } = require('../src/config/db');
const createApp = require('../src/app');
const { seedDatabase } = require('../src/seed/seed');
const { Subject, Semester, User } = require('../src/models');

const mlUrl = process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000';

let app;
let mlOnline = false;
let facultyToken;
let aanyaToken;
let aanyaId;
let mathId;
let sem4Id;

beforeAll(async () => {
  try {
    const h = await axios.get(`${mlUrl}/health`, { timeout: 1500 });
    mlOnline = Boolean(h.data?.model_loaded);
  } catch {
    mlOnline = false;
  }

  await connectDB(process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:59998/nonexistent-force-memory');
  await mongoose.connection.dropDatabase();
  await seedDatabase();
  app = createApp();

  const facLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'faculty@spprs.edu', password: 'Faculty@123' });
  facultyToken = facLogin.body.accessToken;

  const stuLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'aanya.sharma@spprs.edu', password: 'Student@123' });
  aanyaToken = stuLogin.body.accessToken;
  aanyaId = stuLogin.body.user.id;

  mathId = String((await Subject.findOne({ code: 'MATH204' }))._id);
  sem4Id = String((await Semester.findOne({ isCurrent: true }))._id);
});

afterAll(async () => {
  await disconnectDB();
});

describe('E2E: Faculty marks entry -> Prediction update -> Student recommendations', () => {
  test('changing marks updates prediction inputs and student recommendations', async () => {
    if (!mlOnline) {
      // Skip live ML assertion cleanly only when FastAPI is not running.
      console.warn(`[E2E] Skipping live ML check because ${mlUrl} is not reachable.`);
      return;
    }

    const beforePreds = await request(app)
      .get('/api/v1/predictions')
      .set('Authorization', `Bearer ${aanyaToken}`);
    expect(beforePreds.status).toBe(200);

    // 1. Faculty updates Aanya's MATH204 marks from weak (44) to strong (86)
    const entryRes = await request(app)
      .put('/api/v1/records')
      .set('Authorization', `Bearer ${facultyToken}`)
      .send({
        entries: [{ studentId: aanyaId, subjectId: mathId, semesterId: sem4Id, internal: 86, assignment: 90 }],
      });
    expect(entryRes.status).toBe(200);
    expect(entryRes.body.predictionResults[0].refreshed).toBe(true);

    // 2. Student fetches updated prediction — inputs snapshot reflects 86 internal & fresh ML status
    const afterPreds = await request(app)
      .get('/api/v1/predictions')
      .set('Authorization', `Bearer ${aanyaToken}`);
    expect(afterPreds.status).toBe(200);
    const mathPred = afterPreds.body.latest.find((p) => String(p.subjectId?._id) === mathId);
    expect(mathPred).toBeTruthy();
    expect(mathPred.status).toBe('fresh');
    expect(mathPred.inputs.internal_marks).toBe(86);
    expect(mathPred.predicted).toBeGreaterThan(60);

    // 3. Student sees updated Advanced recommendation for MATH204
    const recs = await request(app)
      .get('/api/v1/recommendations?status=Active')
      .set('Authorization', `Bearer ${aanyaToken}`);
    expect(recs.status).toBe(200);
    expect(
      recs.body.items.some((r) => String(r.subjectId?._id) === mathId && r.level === 'Advanced')
    ).toBe(true);
  });
});
