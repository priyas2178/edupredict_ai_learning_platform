import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './theme/ThemeContext';
import { AuthProvider, useAuth, homePathForRole } from './hooks/AuthContext';
import { AppShell } from './components/layout/AppShell';
import { LoadingState } from './components/ui/Primitives';

import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { ProfilePage } from './pages/ProfilePage';

import { StudentDashboard } from './pages/student/StudentDashboard';
import { StudentAcademics } from './pages/student/StudentAcademics';
import { StudentPrediction } from './pages/student/StudentPrediction';
import { StudentSubjectAnalysis } from './pages/student/StudentSubjectAnalysis';
import { StudentLearningPlan } from './pages/student/StudentLearningPlan';
import { StudentProgress } from './pages/student/StudentProgress';
import { StudentAchievements } from './pages/student/StudentAchievements';

import { FacultyDashboard } from './pages/faculty/FacultyDashboard';
import { FacultyStudents } from './pages/faculty/FacultyStudents';
import { FacultyStudentDetail } from './pages/faculty/FacultyStudentDetail';
import { FacultyDataEntry } from './pages/faculty/FacultyDataEntry';
import { FacultyResources } from './pages/faculty/FacultyResources';

import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminManage } from './pages/admin/AdminManage';
import { AdminModels } from './pages/admin/AdminModels';
import { AdminAuditLog } from './pages/admin/AdminAuditLog';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 25000, retry: 1, refetchOnWindowFocus: false },
  },
});

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <LoadingState label="Checking your session..." />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={homePathForRole(user.role)} replace />;
  }
  return children;
}

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<AuthPage initialMode="login" />} />
              <Route path="/register" element={<AuthPage initialMode="register" />} />
              <Route path="/reset-password" element={<AuthPage initialMode="reset" />} />

              {/* Student */}
              <Route
                path="/student"
                element={
                  <ProtectedRoute allowedRoles={['student']}>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<StudentDashboard />} />
                <Route path="academics" element={<StudentAcademics />} />
                <Route path="prediction" element={<StudentPrediction />} />
                <Route path="analysis" element={<StudentSubjectAnalysis />} />
                <Route path="learning-plan" element={<StudentLearningPlan />} />
                <Route path="progress" element={<StudentProgress />} />
                <Route path="achievements" element={<StudentAchievements />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>

              {/* Faculty */}
              <Route
                path="/faculty"
                element={
                  <ProtectedRoute allowedRoles={['faculty']}>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<FacultyDashboard />} />
                <Route path="students" element={<FacultyStudents />} />
                <Route path="students/:id" element={<FacultyStudentDetail />} />
                <Route path="data-entry" element={<FacultyDataEntry />} />
                <Route path="resources" element={<FacultyResources />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>

              {/* Admin */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AppShell />
                  </ProtectedRoute>
                }
              >
                <Route index element={<AdminDashboard />} />
                <Route path="manage" element={<AdminManage />} />
                <Route path="models" element={<AdminModels />} />
                <Route path="audit-log" element={<AdminAuditLog />} />
                <Route path="profile" element={<ProfilePage />} />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
