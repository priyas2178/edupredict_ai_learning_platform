const { z } = require('zod');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long.')
  .regex(/[a-zA-Z]/, 'Password must include at least one letter.')
  .regex(/[0-9]/, 'Password must include at least one number.');

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name is required.').max(120),
    email: z.string().trim().email('Enter a valid email address.'),
    registerNo: z.string().trim().min(3, 'Register number is required.').max(40),
    department: z.string().trim().min(1, 'Please select your department.').max(120).optional(),
    year: z.string().trim().min(1, 'Please select your year.').max(40).optional(),
    classId: z.string().trim().min(1, 'Please select your class.').optional(),
    password: passwordSchema,
    // Intentionally omit `role` so server always enforces student (FR-AUTH-06).
  })
  .refine((data) => Boolean(data.classId) || (Boolean(data.department) && Boolean(data.year)), {
    message: 'Please select your department and year.',
    path: ['year'],
  });

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
});

const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Reset token is required.'),
  newPassword: passwordSchema,
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: passwordSchema,
});

const updateMeSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(24).optional(),
  address: z.string().trim().max(300).optional(),
  studyGoal: z.string().trim().max(240).optional(),
  availability: z
    .object({
      mon: z.number().min(0).max(16),
      tue: z.number().min(0).max(16),
      wed: z.number().min(0).max(16),
      thu: z.number().min(0).max(16),
      fri: z.number().min(0).max(16),
      sat: z.number().min(0).max(16),
      sun: z.number().min(0).max(16),
    })
    .optional(),
});

const markScore = z.number().min(0, 'Must be between 0 and 100.').max(100, 'Must be between 0 and 100.');

const recordUpsertSchema = z.object({
  entries: z
    .array(
      z.object({
        studentId: z.string().min(1),
        subjectId: z.string().min(1),
        semesterId: z.string().min(1),
        internal: markScore.nullable().optional(),
        assignment: markScore.nullable().optional(),
        previous: markScore.nullable().optional(),
        final: markScore.nullable().optional(),
      })
    )
    .min(1),
});

const attendanceUpsertSchema = z.object({
  entries: z
    .array(
      z
        .object({
          studentId: z.string().min(1),
          subjectId: z.string().min(1),
          semesterId: z.string().min(1),
          held: z.number().int().min(0).max(500),
          attended: z.number().int().min(0).max(500),
        })
        .refine((v) => v.attended <= v.held, {
          message: 'Classes attended cannot exceed classes held.',
          path: ['attended'],
        })
    )
    .min(1),
});

const studyLogSchema = z.object({
  subjectId: z.string().min(1, 'Subject is required.'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
  hours: z.number().min(0.1, 'Hours must be greater than 0.').max(16, 'Cannot exceed 16 hours per day.'),
  notes: z.string().max(240).optional(),
});

const taskStatusSchema = z.object({
  status: z.enum(['Pending', 'Started', 'Completed', 'Skipped']),
});

const resourceCreateSchema = z.object({
  subjectId: z.string().min(1),
  topic: z.string().trim().min(2).max(120),
  level: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  type: z.enum(['tutorial', 'practice', 'exercise', 'revision', 'video']).default('tutorial'),
  title: z.string().trim().min(2).max(160),
  url: z
    .string()
    .trim()
    .refine((v) => v === '' || /^https?:\/\/.+/i.test(v), {
      message: 'Provide a valid http(s) URL or leave empty.',
    })
    .default(''),
  minutes: z.number().min(10).max(120).default(35),
});

const settingsSchema = z.object({
  excellentMin: z.number().min(0).max(100).optional(),
  goodMin: z.number().min(0).max(100).optional(),
  atRiskMax: z.number().min(0).max(100).optional(),
  attendanceThreshold: z.number().min(0).max(100).optional(),
  dropFlagThreshold: z.number().min(1).max(100).optional(),
  scoreWeights: z
    .object({
      internal: z.number().min(0).max(1),
      assignment: z.number().min(0).max(1),
      previous: z.number().min(0).max(1),
    })
    .optional(),
});

module.exports = {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  updateMeSchema,
  recordUpsertSchema,
  attendanceUpsertSchema,
  studyLogSchema,
  taskStatusSchema,
  resourceCreateSchema,
  settingsSchema,
};
