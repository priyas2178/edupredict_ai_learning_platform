const bcrypt = require('bcryptjs');
const env = require('../config/env');
const {
  User,
  StudentProfile,
  FacultyProfile,
  FacultyAssignment,
  ClassGroup,
  Department,
  RefreshToken,
  PasswordResetToken,
} = require('../models');
const { DEFAULT_ACADEMIC_YEAR, DEPARTMENTS, YEARS } = require('../config/departments');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
  randomToken,
} = require('../utils/tokens');
const { AppError } = require('../utils/errors');
const { logAudit } = require('../services/auditService');

const REFRESH_COOKIE = 'spprs_refresh';

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    path: '/api/v1/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    path: '/api/v1/auth',
  });
}

async function issueSession(res, user) {
  const accessToken = signAccessToken(user);
  const jti = randomToken(16);
  const refreshToken = signRefreshToken(user, jti);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await RefreshToken.create({ userId: user._id, tokenHash: hashToken(refreshToken), expiresAt });
  setRefreshCookie(res, refreshToken);
  return { accessToken, refreshToken };
}

async function buildUserPayload(user) {
  const base = {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt,
  };
  if (user.role === 'student') {
    const profile = await StudentProfile.findOne({ userId: user._id })
      .populate('classId', 'name department academicYear')
      .lean();
    base.profile = profile;
  } else if (user.role === 'faculty') {
    const profile = await FacultyProfile.findOne({ userId: user._id }).lean();
    const assignments = await FacultyAssignment.find({ facultyId: user._id })
      .populate('subjectId', 'code name credits semesterNo')
      .populate('classId', 'name department academicYear')
      .populate('semesterId', 'number academicYear isCurrent')
      .lean();
    base.profile = profile;
    base.assignments = assignments;
  }
  return base;
}

async function register(req, res) {
  const { name, email, registerNo, classId, department, year, password } = req.body;

  const existingEmail = await User.findOne({ email: email.toLowerCase() }).lean();
  if (existingEmail) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists.', [
      { field: 'email', message: 'Email is already registered.' },
    ]);
  }

  const existingReg = await StudentProfile.findOne({ registerNo: registerNo.toUpperCase() }).lean();
  if (existingReg) {
    throw new AppError(409, 'REGISTER_NO_EXISTS', 'This register number is already registered.', [
      { field: 'registerNo', message: 'Register number is already in use.' },
    ]);
  }

  let classDoc = null;
  let resolvedDepartment = department ? department.trim().toUpperCase() : '';
  let resolvedYear = year ? year.trim() : '';

  if (classId) {
    classDoc = await ClassGroup.findById(classId).lean();
    if (!classDoc) {
      throw new AppError(400, 'INVALID_CLASS', 'Selected class does not exist.', [
        { field: 'classId', message: 'Please choose a valid class.' },
      ]);
    }
    if (!resolvedDepartment) resolvedDepartment = classDoc.department;
    if (!resolvedYear) resolvedYear = classDoc.name;
  } else {
    const deptDoc =
      (await Department.findOne({ code: resolvedDepartment, isActive: true }).lean()) ||
      DEPARTMENTS.find((d) => d.code.toUpperCase() === resolvedDepartment || d.name.toLowerCase() === department.trim().toLowerCase());

    if (!deptDoc) {
      throw new AppError(400, 'INVALID_DEPARTMENT', 'Selected department is not valid.', [
        { field: 'department', message: 'Please choose a valid department.' },
      ]);
    }
    resolvedDepartment = deptDoc.code;

    if (!YEARS.includes(resolvedYear)) {
      throw new AppError(400, 'INVALID_YEAR', 'Selected year is not valid.', [
        { field: 'year', message: 'Please choose 1st Year, 2nd Year, 3rd Year, or 4th Year.' },
      ]);
    }

    await Department.updateOne(
      { code: resolvedDepartment },
      { $setOnInsert: { code: resolvedDepartment, name: deptDoc.name, isActive: true } },
      { upsert: true }
    );

    classDoc = await ClassGroup.findOneAndUpdate(
      {
        name: resolvedYear,
        department: resolvedDepartment,
        academicYear: DEFAULT_ACADEMIC_YEAR,
      },
      {
        $setOnInsert: {
          name: resolvedYear,
          department: resolvedDepartment,
          academicYear: DEFAULT_ACADEMIC_YEAR,
          isActive: true,
        },
      },
      { upsert: true, new: true }
    ).lean();
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  // FR-AUTH-06: Always assign student role server-side, ignoring any role passed in request body.
  const user = await User.create({
    name,
    email: email.toLowerCase(),
    passwordHash,
    role: 'student',
    isActive: true,
    lastLoginAt: new Date(),
  });

  await StudentProfile.create({
    userId: user._id,
    registerNo: registerNo.toUpperCase(),
    department: resolvedDepartment,
    year: resolvedYear,
    classId: classDoc._id,
  });

  const { accessToken } = await issueSession(res, user);
  await logAudit({
    actorId: user._id,
    action: 'REGISTER',
    entity: 'User',
    entityId: user._id,
    newValue: {
      email: user.email,
      role: 'student',
      registerNo: registerNo.toUpperCase(),
      department: resolvedDepartment,
      year: resolvedYear,
    },
  });

  return res.status(201).json({
    accessToken,
    user: await buildUserPayload(user),
  });
}

async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email: email.toLowerCase() });

  // General message so we don't leak account existence (UC-02).
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  if (!user.isActive) {
    throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'Your account has been deactivated. Contact an administrator.');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const { accessToken } = await issueSession(res, user);
  return res.json({
    accessToken,
    user: await buildUserPayload(user),
  });
}

async function refresh(req, res) {
  const rawToken = req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken;
  if (!rawToken) {
    throw new AppError(401, 'NO_REFRESH_TOKEN', 'Refresh session not found. Please sign in.');
  }

  let payload;
  try {
    payload = verifyRefreshToken(rawToken);
  } catch {
    clearRefreshCookie(res);
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Session expired. Please sign in again.');
  }

  const tokenHash = hashToken(rawToken);
  const stored = await RefreshToken.findOne({ tokenHash, revokedAt: null });
  if (!stored || stored.expiresAt < new Date()) {
    clearRefreshCookie(res);
    throw new AppError(401, 'REFRESH_REVOKED', 'Session is no longer valid. Please sign in again.');
  }

  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) {
    stored.revokedAt = new Date();
    await stored.save();
    clearRefreshCookie(res);
    throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'Account is deactivated.');
  }

  // Rotate refresh token.
  stored.revokedAt = new Date();
  await stored.save();
  const { accessToken } = await issueSession(res, user);

  return res.json({
    accessToken,
    user: await buildUserPayload(user),
  });
}

async function logout(req, res) {
  const rawToken = req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken;
  if (rawToken) {
    await RefreshToken.updateOne(
      { tokenHash: hashToken(rawToken), revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }
  clearRefreshCookie(res);
  return res.status(200).json({ message: 'Signed out successfully.' });
}

async function forgotPassword(req, res) {
  const { email } = req.body;
  const user = await User.findOne({ email: email.toLowerCase(), isActive: true });

  // Always return same generic message (UC-03) so email existence is not leaked.
  const response = {
    message: 'If an active account matches that email, a single-use password reset link valid for 30 minutes has been sent.',
  };

  if (user) {
    const rawReset = randomToken(24);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await PasswordResetToken.create({
      userId: user._id,
      tokenHash: hashToken(rawReset),
      expiresAt,
    });
    if (!env.isProd) {
      // Dev-only preview token so local users/tests can complete reset without SMTP.
      response.devResetToken = rawReset;
    }
  }

  return res.json(response);
}

async function resetPassword(req, res) {
  const { token, newPassword } = req.body;
  const tokenHash = hashToken(token);
  const record = await PasswordResetToken.findOne({ tokenHash });

  if (!record || record.usedAt || record.expiresAt < new Date()) {
    throw new AppError(400, 'INVALID_RESET_TOKEN', 'This reset link is invalid, expired, or has already been used.');
  }

  const user = await User.findById(record.userId);
  if (!user || !user.isActive) {
    throw new AppError(403, 'ACCOUNT_DEACTIVATED', 'Account is inactive.');
  }

  user.passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);
  await user.save();

  record.usedAt = new Date();
  await record.save();

  // Invalidate all existing refresh tokens (UC-03).
  await RefreshToken.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });

  return res.json({ message: 'Password updated successfully. Please sign in with your new password.' });
}

async function getMe(req, res) {
  return res.json({ user: await buildUserPayload(req.user) });
}

async function updateMe(req, res) {
  const { name, phone, address, studyGoal, availability } = req.body;
  if (name) {
    req.user.name = name;
    await req.user.save();
  }

  if (req.user.role === 'student') {
    const update = {};
    if (phone !== undefined) update.phone = phone;
    if (address !== undefined) update.address = address;
    if (studyGoal !== undefined) update.studyGoal = studyGoal;
    if (availability !== undefined) update.availability = availability;
    // Register number, class, and email cannot be changed by student (FR-PRO-02).
    if (Object.keys(update).length > 0) {
      await StudentProfile.findOneAndUpdate({ userId: req.user._id }, { $set: update }, { new: true });
    }
  }

  return res.json({ user: await buildUserPayload(req.user) });
}

async function uploadPhoto(req, res) {
  if (!req.file) {
    throw new AppError(400, 'NO_FILE', 'Please select a JPG or PNG image.');
  }
  const photoUrl = `/uploads/${req.file.filename}`;
  if (req.user.role === 'student') {
    await StudentProfile.findOneAndUpdate({ userId: req.user._id }, { $set: { photoUrl } });
  }
  return res.json({ photoUrl, user: await buildUserPayload(req.user) });
}

async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id);
  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Current password is incorrect.', [
      { field: 'currentPassword', message: 'Current password does not match.' },
    ]);
  }
  user.passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);
  await user.save();
  await RefreshToken.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  return res.json({ message: 'Password changed successfully.' });
}

async function listPublicClasses(_req, res) {
  const [dbDepartments, classes] = await Promise.all([
    Department.find({ isActive: true }).sort({ name: 1 }).lean(),
    ClassGroup.find({ isActive: true }).sort({ department: 1, name: 1 }).lean(),
  ]);
  const deptMap = new Map(DEPARTMENTS.map((d) => [d.code, { ...d }]));
  for (const d of dbDepartments) {
    deptMap.set(d.code, { code: d.code, name: d.name, _id: d._id });
  }
  return res.json({ departments: [...deptMap.values()], years: YEARS, classes });
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
  getMe,
  updateMe,
  uploadPhoto,
  changePassword,
  listPublicClasses,
  buildUserPayload,
};
