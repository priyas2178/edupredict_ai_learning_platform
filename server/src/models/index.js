const mongoose = require('mongoose');

const { Schema } = mongoose;
const ObjectId = Schema.Types.ObjectId;

const defaultAvailability = () => ({
  mon: 2,
  tue: 2,
  wed: 2,
  thu: 2,
  fri: 2,
  sat: 3,
  sun: 2,
});

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['student', 'faculty', 'admin'], required: true, default: 'student' },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const departmentSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const classGroupSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    department: { type: String, required: true, trim: true },
    academicYear: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
classGroupSchema.index({ name: 1, department: 1, academicYear: 1 }, { unique: true });

const semesterSchema = new Schema(
  {
    number: { type: Number, required: true, min: 1, max: 12 },
    academicYear: { type: String, required: true, trim: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isCurrent: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
semesterSchema.index({ number: 1, academicYear: 1 }, { unique: true });

const subjectSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    credits: { type: Number, required: true, min: 1, max: 10, default: 3 },
    semesterNo: { type: Number, required: true, min: 1, max: 12 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const studentProfileSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true, unique: true },
    registerNo: { type: String, required: true, unique: true, uppercase: true, trim: true },
    department: { type: String, default: '', trim: true },
    year: { type: String, default: '', trim: true },
    classId: { type: ObjectId, ref: 'ClassGroup', required: true },
    phone: { type: String, default: '', trim: true },
    address: { type: String, default: '', trim: true },
    photoUrl: { type: String, default: '' },
    studyGoal: { type: String, default: 'Maintain steady weekly progress', trim: true },
    entrancePercentage: { type: Number, min: 0, max: 100, default: null },
    currentSemesterNo: { type: Number, min: 1, max: 12, default: 4 },
    availability: {
      mon: { type: Number, min: 0, max: 16, default: 2 },
      tue: { type: Number, min: 0, max: 16, default: 2 },
      wed: { type: Number, min: 0, max: 16, default: 2 },
      thu: { type: Number, min: 0, max: 16, default: 2 },
      fri: { type: Number, min: 0, max: 16, default: 2 },
      sat: { type: Number, min: 0, max: 16, default: 3 },
      sun: { type: Number, min: 0, max: 16, default: 2 },
    },
  },
  { timestamps: true }
);
studentProfileSchema.pre('validate', function preValidate(next) {
  if (!this.availability) this.availability = defaultAvailability();
  next();
});

const facultyProfileSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true, unique: true },
    employeeNo: { type: String, required: true, unique: true, uppercase: true, trim: true },
    department: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

const facultyAssignmentSchema = new Schema(
  {
    facultyId: { type: ObjectId, ref: 'User', required: true },
    subjectId: { type: ObjectId, ref: 'Subject', required: true },
    classId: { type: ObjectId, ref: 'ClassGroup', required: true },
    semesterId: { type: ObjectId, ref: 'Semester', required: true },
  },
  { timestamps: true }
);
facultyAssignmentSchema.index(
  { facultyId: 1, subjectId: 1, classId: 1, semesterId: 1 },
  { unique: true }
);

const enrollmentSchema = new Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    subjectId: { type: ObjectId, ref: 'Subject', required: true },
    semesterId: { type: ObjectId, ref: 'Semester', required: true },
  },
  { timestamps: true }
);
enrollmentSchema.index({ studentId: 1, subjectId: 1, semesterId: 1 }, { unique: true });

const academicRecordSchema = new Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    subjectId: { type: ObjectId, ref: 'Subject', required: true },
    semesterId: { type: ObjectId, ref: 'Semester', required: true },
    internal: { type: Number, min: 0, max: 100, default: null },
    assignment: { type: Number, min: 0, max: 100, default: null },
    previous: { type: Number, min: 0, max: 100, default: null },
    final: { type: Number, min: 0, max: 100, default: null },
    updatedBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
academicRecordSchema.index({ studentId: 1, subjectId: 1, semesterId: 1 }, { unique: true });

const attendanceSchema = new Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    subjectId: { type: ObjectId, ref: 'Subject', required: true },
    semesterId: { type: ObjectId, ref: 'Semester', required: true },
    held: { type: Number, min: 0, required: true, default: 0 },
    attended: { type: Number, min: 0, required: true, default: 0 },
    updatedBy: { type: ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);
attendanceSchema.index({ studentId: 1, subjectId: 1, semesterId: 1 }, { unique: true });
attendanceSchema.virtual('percentage').get(function percentage() {
  if (!this.held) return 0;
  return Number(((this.attended / this.held) * 100).toFixed(1));
});
attendanceSchema.set('toJSON', { virtuals: true });

const studyLogSchema = new Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    subjectId: { type: ObjectId, ref: 'Subject', required: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    hours: { type: Number, required: true, min: 0.1, max: 16 },
    notes: { type: String, default: '', trim: true, maxlength: 240 },
  },
  { timestamps: true }
);
studyLogSchema.index({ studentId: 1, date: -1 });

const predictionSchema = new Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    subjectId: { type: ObjectId, ref: 'Subject', required: true },
    semesterId: { type: ObjectId, ref: 'Semester', default: null },
    inputs: { type: Schema.Types.Mixed, required: true },
    predicted: { type: Number, required: true, min: 0, max: 100 },
    lower: { type: Number, required: true, min: 0, max: 100 },
    upper: { type: Number, required: true, min: 0, max: 100 },
    category: {
      type: String,
      enum: ['Excellent', 'Good', 'Average', 'At Risk'],
      required: true,
    },
    needsSupport: { type: Boolean, default: false },
    supportReasons: [{ type: String }],
    factors: [{ type: String }],
    factorDetails: { type: [Schema.Types.Mixed], default: [] },
    modelVersion: { type: String, required: true },
    dataSource: { type: String, default: 'synthetic' },
    status: { type: String, enum: ['fresh', 'pending_retry', 'fallback'], default: 'fresh' },
    predictedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
predictionSchema.index({ studentId: 1, predictedAt: -1 });
predictionSchema.index({ studentId: 1, subjectId: 1, predictedAt: -1 });

const resourceSchema = new Schema(
  {
    subjectId: { type: ObjectId, ref: 'Subject', required: true },
    topic: { type: String, required: true, trim: true },
    level: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], required: true },
    type: {
      type: String,
      enum: ['tutorial', 'practice', 'exercise', 'revision', 'video'],
      default: 'tutorial',
    },
    title: { type: String, required: true, trim: true },
    url: { type: String, default: '', trim: true },
    minutes: { type: Number, required: true, min: 10, max: 120, default: 35 },
    addedBy: { type: ObjectId, ref: 'User', required: true },
    reportedBroken: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const recommendationSchema = new Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    subjectId: { type: ObjectId, ref: 'Subject', required: true },
    resourceId: { type: ObjectId, ref: 'Resource', default: null },
    ruleId: { type: String, required: true },
    title: { type: String, required: true },
    reason: { type: String, required: true },
    priority: { type: String, enum: ['High', 'Medium', 'Low'], required: true },
    estimatedMinutes: { type: Number, default: 35 },
    level: { type: String, enum: ['Beginner', 'Intermediate', 'Advanced'], default: 'Beginner' },
    type: { type: String, default: 'tutorial' },
    status: { type: String, enum: ['Active', 'Completed', 'Replaced'], default: 'Active' },
    suggestedByFacultyId: { type: ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);
recommendationSchema.index({ studentId: 1, subjectId: 1, status: 1 });

const studyPlanSchema = new Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    weekStart: { type: String, required: true }, // YYYY-MM-DD (Monday)
    availableHours: { type: Number, default: 0 },
    completion: { type: Number, default: 0, min: 0, max: 100 },
  },
  { timestamps: true }
);
studyPlanSchema.index({ studentId: 1, weekStart: 1 }, { unique: true });

const taskSchema = new Schema(
  {
    studyPlanId: { type: ObjectId, ref: 'StudyPlan', required: true },
    studentId: { type: ObjectId, ref: 'User', required: true },
    subjectId: { type: ObjectId, ref: 'Subject', default: null },
    recommendationId: { type: ObjectId, ref: 'Recommendation', default: null },
    title: { type: String, required: true },
    reason: { type: String, default: '' },
    priority: { type: String, enum: ['High', 'Medium', 'Low'], default: 'Medium' },
    date: { type: String, required: true }, // YYYY-MM-DD
    minutes: { type: Number, required: true, min: 10, max: 60 },
    status: {
      type: String,
      enum: ['Pending', 'Started', 'Completed', 'Skipped'],
      default: 'Pending',
    },
    isRevision: { type: Boolean, default: false },
    revisionDay: { type: Number, default: null }, // 1, 3, or 7
  },
  { timestamps: true }
);
taskSchema.index({ studentId: 1, date: 1 });

const notificationSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: ['at_risk', 'attendance', 'mark_drop', 'faculty_alert', 'system'],
      default: 'system',
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    conditionKey: { type: String, required: true },
    active: { type: Boolean, default: true },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);
notificationSchema.index({ userId: 1, conditionKey: 1, active: 1 });

const auditLogSchema = new Schema(
  {
    actorId: { type: ObjectId, ref: 'User', default: null },
    action: { type: String, required: true },
    entity: { type: String, required: true },
    entityId: { type: String, default: null },
    oldValue: { type: Schema.Types.Mixed, default: null },
    newValue: { type: Schema.Types.Mixed, default: null },
    meta: { type: Schema.Types.Mixed, default: null },
    createdAt: { type: Date, default: Date.now, immutable: true },
  },
  { versionKey: false }
);
auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });

const supportNoteSchema = new Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    authorId: { type: ObjectId, ref: 'User', required: true },
    note: { type: String, required: true, trim: true, maxlength: 1000 },
    suggestedTaskTitle: { type: String, default: '', trim: true },
  },
  { timestamps: true }
);

const achievementSchema = new Schema(
  {
    studentId: { type: ObjectId, ref: 'User', required: true },
    badgeKey: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    earnedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
achievementSchema.index({ studentId: 1, badgeKey: 1 }, { unique: true });

const refreshTokenSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const passwordResetTokenSchema = new Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

const settingSchema = new Schema(
  {
    key: { type: String, unique: true, default: 'global' },
    excellentMin: { type: Number, default: 85, min: 0, max: 100 },
    goodMin: { type: Number, default: 70, min: 0, max: 100 },
    atRiskMax: { type: Number, default: 50, min: 0, max: 100 },
    attendanceThreshold: { type: Number, default: 75, min: 0, max: 100 },
    dropFlagThreshold: { type: Number, default: 15, min: 1, max: 100 },
    scoreWeights: {
      internal: { type: Number, default: 0.5 },
      assignment: { type: Number, default: 0.2 },
      previous: { type: Number, default: 0.3 },
    },
    updatedBy: { type: ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

module.exports = {
  User: mongoose.model('User', userSchema),
  Department: mongoose.model('Department', departmentSchema),
  ClassGroup: mongoose.model('ClassGroup', classGroupSchema),
  Semester: mongoose.model('Semester', semesterSchema),
  Subject: mongoose.model('Subject', subjectSchema),
  StudentProfile: mongoose.model('StudentProfile', studentProfileSchema),
  FacultyProfile: mongoose.model('FacultyProfile', facultyProfileSchema),
  FacultyAssignment: mongoose.model('FacultyAssignment', facultyAssignmentSchema),
  Enrollment: mongoose.model('Enrollment', enrollmentSchema),
  AcademicRecord: mongoose.model('AcademicRecord', academicRecordSchema),
  Attendance: mongoose.model('Attendance', attendanceSchema),
  StudyLog: mongoose.model('StudyLog', studyLogSchema),
  Prediction: mongoose.model('Prediction', predictionSchema),
  Resource: mongoose.model('Resource', resourceSchema),
  Recommendation: mongoose.model('Recommendation', recommendationSchema),
  StudyPlan: mongoose.model('StudyPlan', studyPlanSchema),
  Task: mongoose.model('Task', taskSchema),
  Notification: mongoose.model('Notification', notificationSchema),
  AuditLog: mongoose.model('AuditLog', auditLogSchema),
  SupportNote: mongoose.model('SupportNote', supportNoteSchema),
  Achievement: mongoose.model('Achievement', achievementSchema),
  RefreshToken: mongoose.model('RefreshToken', refreshTokenSchema),
  PasswordResetToken: mongoose.model('PasswordResetToken', passwordResetTokenSchema),
  Setting: mongoose.model('Setting', settingSchema),
};
