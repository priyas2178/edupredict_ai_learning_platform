const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'SPPRS REST API',
    version: '1.0.0',
    description:
      'AI-Based Student Performance Prediction and Personalized Learning Recommendation System REST API (SRS v1.0). All protected routes use JWT Bearer access tokens with role-based access control and ownership scoping.',
  },
  servers: [{ url: '/api/v1', description: 'Version 1 API base path' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      refreshCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'spprs_refresh',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string', example: 'Some fields are invalid.' },
              details: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    field: { type: 'string' },
                    message: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
      RegisterRequest: {
        type: 'object',
        required: ['name', 'email', 'registerNo', 'classId', 'password'],
        properties: {
          name: { type: 'string' },
          email: { type: 'string', format: 'email' },
          registerNo: { type: 'string' },
          classId: { type: 'string' },
          password: { type: 'string', minLength: 8 },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string' },
        },
      },
      RecordEntry: {
        type: 'object',
        required: ['studentId', 'subjectId', 'semesterId'],
        properties: {
          studentId: { type: 'string' },
          subjectId: { type: 'string' },
          semesterId: { type: 'string' },
          internal: { type: 'number', minimum: 0, maximum: 100, nullable: true },
          assignment: { type: 'number', minimum: 0, maximum: 100, nullable: true },
          previous: { type: 'number', minimum: 0, maximum: 100, nullable: true },
          final: { type: 'number', minimum: 0, maximum: 100, nullable: true },
        },
      },
      AttendanceEntry: {
        type: 'object',
        required: ['studentId', 'subjectId', 'semesterId', 'held', 'attended'],
        properties: {
          studentId: { type: 'string' },
          subjectId: { type: 'string' },
          semesterId: { type: 'string' },
          held: { type: 'integer', minimum: 0, maximum: 500 },
          attended: { type: 'integer', minimum: 0, maximum: 500 },
        },
      },
      StudyLogRequest: {
        type: 'object',
        required: ['subjectId', 'date', 'hours'],
        properties: {
          subjectId: { type: 'string' },
          date: { type: 'string', example: '2026-12-24' },
          hours: { type: 'number', minimum: 0.1, maximum: 16 },
          notes: { type: 'string' },
        },
      },
      ResourceRequest: {
        type: 'object',
        required: ['subjectId', 'topic', 'level', 'title'],
        properties: {
          subjectId: { type: 'string' },
          topic: { type: 'string' },
          level: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
          type: { type: 'string', enum: ['tutorial', 'practice', 'exercise', 'revision', 'video'] },
          title: { type: 'string' },
          url: { type: 'string', description: 'Optional HTTP(S) URL; leave empty if not yet added.' },
          minutes: { type: 'integer', minimum: 10, maximum: 120 },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/health': { get: { tags: ['System'], summary: 'API health check', security: [], responses: { 200: { description: 'OK' } } } },
    '/public/classes': { get: { tags: ['Auth'], summary: 'List active classes for student registration', security: [], responses: { 200: { description: 'List of classes' } } } },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Self-register student account (server always assigns student role)',
        security: [],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterRequest' } } } },
        responses: { 201: { description: 'Created student account & tokens' }, 409: { description: 'Email or registerNo conflict' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in with email and password (rate limited)',
        security: [],
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginRequest' } } } },
        responses: { 200: { description: 'Access token issued & refresh cookie set' }, 401: { description: 'Invalid credentials' }, 403: { description: 'Account deactivated' } },
      },
    },
    '/auth/refresh': { post: { tags: ['Auth'], summary: 'Rotate httpOnly refresh cookie and renew access token', security: [{ refreshCookie: [] }], responses: { 200: { description: 'New access token' }, 401: { description: 'Invalid/revoked refresh token' } } } },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke refresh token and clear cookie', security: [], responses: { 200: { description: 'Signed out' } } } },
    '/auth/forgot-password': { post: { tags: ['Auth'], summary: 'Request single-use 30-min reset token', security: [], responses: { 200: { description: 'Generic confirmation message' } } } },
    '/auth/reset-password': { post: { tags: ['Auth'], summary: 'Reset password using single-use token', security: [], responses: { 200: { description: 'Password updated' }, 400: { description: 'Invalid/used/expired token' } } } },
    '/users/me': {
      get: { tags: ['Users'], summary: 'Get authenticated user profile', responses: { 200: { description: 'User payload' } } },
      patch: { tags: ['Users'], summary: 'Update own profile & weekly study availability', responses: { 200: { description: 'Updated profile' } } },
    },
    '/users/me/photo': { post: { tags: ['Users'], summary: 'Upload JPG/PNG profile photo (max 2 MB)', responses: { 200: { description: 'Photo uploaded' }, 413: { description: 'File too large' } } } },
    '/users/me/change-password': { post: { tags: ['Users'], summary: 'Change password after verifying current password', responses: { 200: { description: 'Password changed' } } } },
    '/students': {
      get: {
        tags: ['Students'],
        summary: 'List students (admin all, faculty assigned) with search/filter/pagination',
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'classId', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['support', 'active', 'inactive'] } },
        ],
        responses: { 200: { description: 'Paginated students' } },
      },
      post: { tags: ['Students'], summary: 'Create student (admin)', responses: { 201: { description: 'Created' } } },
    },
    '/students/{id}': {
      get: { tags: ['Students'], summary: 'Get student detail (owner, assigned faculty, admin)', responses: { 200: { description: 'Detail payload' }, 403: { description: 'Forbidden' } } },
      patch: { tags: ['Students'], summary: 'Update student (admin)', responses: { 200: { description: 'Updated' } } },
      delete: { tags: ['Students'], summary: 'Deactivate student or permanently delete if no academic history (admin)', responses: { 200: { description: 'Done' }, 409: { description: 'Has academic history' } } },
    },
    '/students/{id}/notes': { post: { tags: ['Students'], summary: 'Add private support note and optional suggested task (faculty/admin)', responses: { 201: { description: 'Note created' } } } },
    '/faculty': { get: { tags: ['Admin'], summary: 'List faculty (admin)' }, post: { tags: ['Admin'], summary: 'Create faculty (admin)' } },
    '/faculty/{id}': { patch: { tags: ['Admin'], summary: 'Update faculty (admin)' }, delete: { tags: ['Admin'], summary: 'Deactivate faculty (admin)' } },
    '/departments': { get: { tags: ['Structure'], summary: 'List departments' }, post: { tags: ['Structure'], summary: 'Create department (admin)' } },
    '/classes': { get: { tags: ['Structure'], summary: 'List classes' }, post: { tags: ['Structure'], summary: 'Create class (admin)' } },
    '/semesters': { get: { tags: ['Structure'], summary: 'List semesters' }, post: { tags: ['Structure'], summary: 'Create semester (admin)' } },
    '/subjects': { get: { tags: ['Structure'], summary: 'List subjects' }, post: { tags: ['Structure'], summary: 'Create subject (admin)' } },
    '/assignments': { get: { tags: ['Admin'], summary: 'List faculty assignments' }, post: { tags: ['Admin'], summary: 'Assign faculty to subject/class/semester (admin)' } },
    '/assignments/{id}': { delete: { tags: ['Admin'], summary: 'Remove faculty assignment (admin)' } },
    '/enrollments/bulk': { post: { tags: ['Admin'], summary: 'Bulk enroll students into subjects (admin)' } },
    '/settings': { get: { tags: ['Settings'], summary: 'Get threshold & weight settings' }, patch: { tags: ['Settings'], summary: 'Update thresholds & weights (admin)' } },
    '/audit-logs': { get: { tags: ['Audit'], summary: 'List append-only audit logs with filters (admin)' } },
    '/records': {
      get: {
        tags: ['Academic Data'],
        summary: 'List marks records (scoped; pass includeEnrolled=true for entry grid)',
        parameters: [{ name: 'includeEnrolled', in: 'query', schema: { type: 'boolean' } }],
        responses: { 200: { description: 'Marks records' } },
      },
      put: {
        tags: ['Academic Data'],
        summary: 'Upsert marks, record audit log, refresh predictions & recommendations',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { entries: { type: 'array', items: { $ref: '#/components/schemas/RecordEntry' } } } } } } },
        responses: { 200: { description: 'Updated' }, 403: { description: 'Unassigned subject/class' } },
      },
    },
    '/records/import': { post: { tags: ['Academic Data'], summary: 'Preview (?preview=true) or import Appendix B CSV (max 5 MB)' } },
    '/attendance': {
      get: { tags: ['Academic Data'], summary: 'List attendance records (scoped)' },
      put: {
        tags: ['Academic Data'],
        summary: 'Upsert attendance records (attended <= held) & refresh predictions',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { entries: { type: 'array', items: { $ref: '#/components/schemas/AttendanceEntry' } } } } } } },
      },
    },
    '/study-logs': {
      get: { tags: ['Academic Data'], summary: 'List study logs and daily average' },
      post: {
        tags: ['Academic Data'],
        summary: 'Log study hours (student only; max 16 hrs/day; no future dates)',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/StudyLogRequest' } } } },
      },
    },
    '/predictions': { get: { tags: ['Predictions'], summary: 'Get latest and historical predictions (scoped)' } },
    '/predictions/run': { post: { tags: ['Predictions'], summary: 'Run prediction via internal ML service (falls back to last saved on outage)' } },
    '/predictions/what-if': { post: { tags: ['Predictions'], summary: 'Simulate prediction without saving (scoped)' } },
    '/recommendations': { get: { tags: ['Learning Plan'], summary: 'List personalized recommendations (scoped)' } },
    '/study-plans': { get: { tags: ['Learning Plan'], summary: 'Get weekly study plan and tasks (scoped)' } },
    '/study-plans/regenerate': { post: { tags: ['Learning Plan'], summary: 'Recalculate recommendations and pending plan tasks while keeping completed history' } },
    '/tasks/{id}': { patch: { tags: ['Learning Plan'], summary: 'Update task status (Pending/Started/Completed/Skipped) & schedule spaced revisions' } },
    '/resources': {
      get: { tags: ['Resources'], summary: 'List learning resources' },
      post: {
        tags: ['Resources'],
        summary: 'Create learning resource (faculty assigned subjects / admin)',
        requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/ResourceRequest' } } } },
      },
    },
    '/resources/{id}': { patch: { tags: ['Resources'], summary: 'Edit resource (faculty/admin) or flag broken link (student)' } },
    '/notifications': { get: { tags: ['Notifications'], summary: 'List own notifications (deduplicated per active condition)' } },
    '/notifications/{id}': { patch: { tags: ['Notifications'], summary: 'Mark notification (or "all") as read' } },
    '/achievements': { get: { tags: ['Notifications'], summary: 'List earned achievement badges (scoped)' } },
    '/analytics': { get: { tags: ['Analytics'], summary: 'Cohort/institution analytics (faculty/admin)' } },
    '/reports/students/{id}': { get: { tags: ['Reports'], summary: 'Download PDF performance report with vector progress chart (scoped)' } },
    '/reports/summary.csv': { get: { tags: ['Reports'], summary: 'Export summary CSV (faculty/admin)' } },
    '/models': {
      get: { tags: ['ML Models'], summary: 'List registered ML model versions and CV metrics (admin)' },
      post: { tags: ['ML Models'], summary: 'Retrain candidate models on synthetic or uploaded CSV (admin)' },
    },
    '/models/{version}/activate': { post: { tags: ['ML Models'], summary: 'Confirm activation of candidate model version (admin)' } },
  },
};

module.exports = openApiSpec;
