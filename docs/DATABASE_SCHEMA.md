# SPPRS Database Schema Documentation (MongoDB / Mongoose)

All schemas live in [`server/src/models/index.js`](../server/src/models/index.js) with validation constraints, indexes, and uniqueness rules aligned with **SRS Section 8**.

| Collection | Model | Key Fields | Indexes & Rules |
| :--- | :--- | :--- | :--- |
| `users` | `User` | `name`, `email`, `passwordHash`, `role` (`student` \| `faculty` \| `admin`), `isActive`, `lastLoginAt` | Unique `email` (lowercase) |
| `departments` | `Department` | `code`, `name`, `isActive` | Unique `code` (uppercase) |
| `classgroups` | `ClassGroup` | `name`, `department`, `academicYear`, `isActive` | Unique `(name, department, academicYear)` |
| `semesters` | `Semester` | `number` (1–12), `academicYear`, `startDate`, `endDate`, `isCurrent`, `isActive` | Unique `(number, academicYear)` |
| `subjects` | `Subject` | `code`, `name`, `credits` (1–10), `semesterNo`, `isActive` | Unique `code` (uppercase) |
| `studentprofiles` | `StudentProfile` | `userId`, `registerNo`, `classId`, `phone`, `address`, `photoUrl`, `studyGoal`, `entrancePercentage`, `availability` (`mon`–`sun`, 0–16) | Unique `userId`, unique `registerNo` |
| `facultyprofiles` | `FacultyProfile` | `userId`, `employeeNo`, `department` | Unique `userId`, unique `employeeNo` |
| `facultyassignments` | `FacultyAssignment` | `facultyId`, `subjectId`, `classId`, `semesterId` | Unique `(facultyId, subjectId, classId, semesterId)` |
| `enrollments` | `Enrollment` | `studentId`, `subjectId`, `semesterId` | Unique `(studentId, subjectId, semesterId)` |
| `academicrecords` | `AcademicRecord` | `studentId`, `subjectId`, `semesterId`, `internal`, `assignment`, `previous`, `final` (0–100), `updatedBy` | Unique `(studentId, subjectId, semesterId)` |
| `attendances` | `Attendance` | `studentId`, `subjectId`, `semesterId`, `held`, `attended`, `updatedBy`, virtual `percentage` | Unique `(studentId, subjectId, semesterId)`; `attended <= held` enforced in validator |
| `studylogs` | `StudyLog` | `studentId`, `subjectId`, `date` (`YYYY-MM-DD`), `hours` (0.1–16), `notes` | Index `(studentId, date desc)`; daily total <= 16 enforced in controller |
| `predictions` | `Prediction` | `studentId`, `subjectId`, `semesterId`, `inputs` (snapshot), `predicted`, `lower`, `upper`, `category`, `needsSupport`, `supportReasons`, `factors`, `factorDetails`, `modelVersion`, `dataSource`, `status`, `predictedAt` | Indexes `(studentId, predictedAt desc)` and `(studentId, subjectId, predictedAt desc)` |
| `resources` | `Resource` | `subjectId`, `topic`, `level`, `type`, `title`, `url` (optional, defaults `""`), `minutes` (10–120), `addedBy`, `reportedBroken`, `isActive` | Empty URL permitted until faculty supplies link |
| `recommendations` | `Recommendation` | `studentId`, `subjectId`, `resourceId`, `ruleId`, `title`, `reason`, `priority`, `estimatedMinutes`, `level`, `type`, `status` (`Active` \| `Completed` \| `Replaced`), `suggestedByFacultyId` | Index `(studentId, subjectId, status)` |
| `studyplans` | `StudyPlan` | `studentId`, `weekStart` (Monday ISO), `availableHours`, `completion` (0–100) | Unique `(studentId, weekStart)` |
| `tasks` | `Task` | `studyPlanId`, `studentId`, `subjectId`, `recommendationId`, `title`, `reason`, `priority`, `date`, `minutes` (10–60), `status` (`Pending` \| `Started` \| `Completed` \| `Skipped`), `isRevision`, `revisionDay` (1/3/7) | Index `(studentId, date)` |
| `notifications` | `Notification` | `userId`, `type`, `title`, `message`, `conditionKey`, `active`, `readAt` | Index `(userId, conditionKey, active)` for deduplication |
| `auditlogs` | `AuditLog` | `actorId`, `action`, `entity`, `entityId`, `oldValue`, `newValue`, `meta`, `createdAt` (immutable) | Indexes `(createdAt desc)` and `(actorId, createdAt desc)` — append only |
| `supportnotes` | `SupportNote` | `studentId`, `authorId`, `note`, `suggestedTaskTitle` | Staff-only visibility |
| `achievements` | `Achievement` | `studentId`, `badgeKey`, `title`, `description`, `earnedAt` | Unique `(studentId, badgeKey)` |
| `refreshtokens` | `RefreshToken` | `userId`, `tokenHash` (SHA-256), `expiresAt`, `revokedAt` | Unique `tokenHash`; rotated on every refresh |
| `passwordresettokens` | `PasswordResetToken` | `userId`, `tokenHash` (SHA-256), `expiresAt`, `usedAt` | Unique `tokenHash`; single-use, 30-minute TTL |
| `settings` | `Setting` | `key` (`"global"`), `excellentMin` (85), `goodMin` (70), `atRiskMax` (50), `attendanceThreshold` (75), `dropFlagThreshold` (15), `scoreWeights` (`internal: 0.5, assignment: 0.2, previous: 0.3`) | Unique `key` |

## Soft Delete / Data Retention (BR-8)
Users with academic records, attendance, or predictions cannot be permanently deleted via `DELETE /api/v1/students/:id?permanent=true` (returns `409 HAS_ACADEMIC_HISTORY`). Deactivation sets `isActive: false`, preventing login and token refresh while preserving historical analytics and audit integrity.
