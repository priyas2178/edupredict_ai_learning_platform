/* eslint-disable no-console */
/**
 * Integration verification for Student Registration across all 14 departments x 4 years.
 * Run with Express API listening on API_URL (default http://127.0.0.1:5000/api/v1).
 */
const axios = require('axios');
const { DEPARTMENTS, YEARS } = require('../src/config/departments');
const { connectDB, disconnectDB } = require('../src/config/db');
const { User, StudentProfile, ClassGroup, Department } = require('../src/models');

const API_URL = process.env.API_URL || 'http://127.0.0.1:5000/api/v1';

async function main() {
  const health = await axios.get(`${API_URL}/health`);
  console.log('API /health:', health.data);

  const pub = await axios.get(`${API_URL}/public/classes`);
  console.log('Public departments:', pub.data.departments.length, 'years:', pub.data.years.length, 'classes:', pub.data.classes.length);

  await connectDB();
  const createdEmails = [];
  const createdRegNos = [];

  try {
    let tested = 0;
    for (const dept of DEPARTMENTS) {
      for (const year of YEARS) {
        const idx = String(++tested).padStart(3, '0');
        const email = `verify.reg.${idx}.${dept.code.toLowerCase()}@spprs.edu`;
        const registerNo = `VFY${idx}${dept.code}`.slice(0, 18);
        createdEmails.push(email);
        createdRegNos.push(registerNo);

        const res = await axios.post(`${API_URL}/auth/register`, {
          name: `Verify ${dept.code} ${year}`,
          email,
          registerNo,
          department: dept.code,
          year,
          password: 'Password123',
        });

        if (res.status !== 201 || res.data.user.role !== 'student') {
          throw new Error(`Unexpected response for ${dept.code} ${year}: ${res.status}`);
        }
        const saved = await StudentProfile.findOne({ registerNo }).lean();
        if (!saved || saved.department !== dept.code || saved.year !== year) {
          throw new Error(`DB mismatch for ${dept.code} ${year}: ${JSON.stringify(saved)}`);
        }
      }
    }

    // Confirm duplicate rejection
    let dupRejected = false;
    try {
      await axios.post(`${API_URL}/auth/register`, {
        name: 'Duplicate Check',
        email: createdEmails[0],
        registerNo: 'VFYDUP999',
        department: 'CSE',
        year: '1st Year',
        password: 'Password123',
      });
    } catch (err) {
      dupRejected = err.response?.status === 409;
    }
    if (!dupRejected) throw new Error('Expected 409 for duplicate email');

    console.log(`SUCCESS: Verified ${tested} registrations (14 departments x 4 years) + MongoDB persistence + duplicate check.`);
  } finally {
    const users = await User.find({ email: { $in: createdEmails } }).select('_id').lean();
    const userIds = users.map((u) => u._id);
    await StudentProfile.deleteMany({ registerNo: { $in: createdRegNos } });
    await User.deleteMany({ _id: { $in: userIds } });
    console.log(`Cleaned up ${userIds.length} test registration records.`);
    console.log('DB totals -> Departments:', await Department.countDocuments(), 'ClassGroups:', await ClassGroup.countDocuments());
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error('FAILED:', err.response?.data || err.message);
  process.exit(1);
});
