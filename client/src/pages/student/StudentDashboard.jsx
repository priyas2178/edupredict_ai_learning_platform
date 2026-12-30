import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Flame,
  Gauge,
  Play,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../hooks/AuthContext';
import { api, downloadBlob } from '../../services/api';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PredictionGauge,
  StatusBadge,
  SyntheticNotice,
} from '../../components/ui/Primitives';

export function StudentDashboard() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const detailQ = useQuery({
    queryKey: ['student-detail', user?.id],
    queryFn: async () => (await api.get(`/students/${user.id}`)).data,
    enabled: Boolean(user?.id),
  });

  const studyLogsQ = useQuery({
    queryKey: ['study-logs'],
    queryFn: async () => (await api.get('/study-logs')).data,
  });

  const predQ = useQuery({
    queryKey: ['predictions'],
    queryFn: async () => (await api.get('/predictions')).data,
  });

  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await api.get('/settings')).data,
  });

  const taskMut = useMutation({
    mutationFn: async ({ id, status }) => (await api.patch(`/tasks/${id}`, { status })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['student-detail', user?.id] });
      qc.invalidateQueries({ queryKey: ['study-plans'] });
      qc.invalidateQueries({ queryKey: ['achievements'] });
    },
  });

  if (detailQ.isLoading) return <LoadingState label="Loading your academic dashboard..." />;
  if (detailQ.isError) {
    return <ErrorState message="Could not load dashboard data." onRetry={() => detailQ.refetch()} />;
  }

  const subjects = detailQ.data?.subjects || [];
  const tasks = detailQ.data?.tasks || [];
  const records = detailQ.data?.records || [];
  const predictions = detailQ.data?.predictions || [];
  const overall = predQ.data?.overall;

  const avgInternal = subjects.filter((s) => typeof s.internal === 'number').length
    ? (
        subjects.reduce((acc, s) => acc + (typeof s.internal === 'number' ? s.internal : 0), 0) /
        subjects.filter((s) => typeof s.internal === 'number').length
      ).toFixed(1)
    : null;

  const attThreshold = settingsQ.data?.settings?.attendanceThreshold ?? 75;
  const totalHeld = subjects.reduce((a, s) => a + (s.held || 0), 0);
  const totalAtt = subjects.reduce((a, s) => a + (s.attended || 0), 0);
  const overallAtt = totalHeld > 0 ? ((totalAtt / totalHeld) * 100).toFixed(1) : null;
  const lowAttSubjects = subjects.filter((s) => s.attendancePct !== null && s.attendancePct < attThreshold);

  const activeTasks = tasks.filter((t) => t.status === 'Pending' || t.status === 'Started').slice(0, 3);
  const sortedSubjects = [...subjects].sort((a, b) => (a.score ?? 100) - (b.score ?? 100));
  const highlightSubjects = [
    ...subjects.filter((s) => s.status === 'Strong').slice(0, 2),
    ...sortedSubjects.filter((s) => s.status === 'Weak' || s.prediction?.category === 'At Risk').slice(0, 2),
  ].slice(0, 3);

  // Build semester trend from records
  const semMap = new Map();
  for (const r of records) {
    const semNo = r.semesterId?.number;
    const val = typeof r.final === 'number' ? r.final : r.internal;
    if (!semNo || typeof val !== 'number') continue;
    if (!semMap.has(semNo)) semMap.set(semNo, []);
    semMap.get(semNo).push(val);
  }
  const trendData = [...semMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([semNo, vals]) => ({
      name: `Sem ${semNo}`,
      actual: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)),
      predicted: null,
    }));
  if (overall && trendData.length > 0) {
    trendData[trendData.length - 1] = {
      ...trendData[trendData.length - 1],
      predicted: overall.predicted,
    };
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">
            Welcome back, {user?.name?.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {user?.profile?.classId?.department || 'Academic Portal'} · Semester{' '}
            {detailQ.data?.currentSemester?.number || 'Current'} ·{' '}
            {user?.profile?.registerNo}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/student/academics"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-subtle)]"
          >
            <Clock className="h-4 w-4" /> Log Study Hours
          </Link>
          <button
            type="button"
            onClick={() =>
              downloadBlob(`/reports/students/${user.id}`, `SPPRS_Report_${user?.profile?.registerNo || 'me'}.pdf`)
            }
            className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold"
          >
            <Download className="h-4 w-4" /> Download PDF Report
          </button>
        </div>
      </div>

      <SyntheticNotice dataSource={overall?.dataSource || 'synthetic'} />

      {subjects.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No enrolled subjects yet"
          description="Your student account is ready. Once an administrator enrolls you and faculty enter your marks, attendance, and you log study hours, your personalized prediction and study plan will appear here."
          action={
            <Link to="/student/profile" className="btn-primary inline-flex px-4 py-2 text-sm font-semibold">
              Set Weekly Study Hours
            </Link>
          }
        />
      ) : (
        <>
          {/* Primary row: Gauge + Today's Tasks */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-5 flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold">Predicted Final Marks</h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Credit-weighted estimate · Model {overall?.modelVersion || 'N/A'}
                  </p>
                </div>
                {overall && <StatusBadge status={overall.category} />}
              </div>

              <div className="my-4">
                {overall ? (
                  <PredictionGauge value={overall.predicted} lower={overall.lower} upper={overall.upper} />
                ) : (
                  <div className="py-10 text-center text-sm text-[var(--ink-muted)]">
                    Prediction unavailable until marks, attendance, and study logs are complete.
                  </div>
                )}
              </div>

              <p className="rounded-xl bg-[var(--surface-subtle)] p-3 text-xs text-[var(--ink-muted)]">
                {overall
                  ? `Summary: On track for ${overall.category} (${overall.lower}–${overall.upper} marks).`
                  : 'Complete your study log or ask faculty to enter internal marks.'}{' '}
                {lowAttSubjects.length > 0 &&
                  `Raising attendance in ${lowAttSubjects.map((s) => s.code).join(', ')} above ${attThreshold}% protects your estimate.`}
              </p>
            </Card>

            <Card className="lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold">Today’s Study Tasks</h2>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Prioritized by weakest subject first · {studyLogsQ.data?.avgDailyHours ?? 0} hrs/day logged avg
                  </p>
                </div>
                <Link
                  to="/student/learning-plan"
                  className="text-xs font-semibold text-[#0058BE] hover:underline dark:text-blue-400"
                >
                  Full Plan →
                </Link>
              </div>

              <div className="mt-4 space-y-3">
                {activeTasks.length === 0 ? (
                  <div className="rounded-2xl bg-[var(--surface-subtle)] p-6 text-center text-sm text-[var(--ink-muted)]">
                    All caught up for today! Visit your Learning Plan to review completed items.
                  </div>
                ) : (
                  activeTasks.map((t) => (
                    <div
                      key={t._id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] p-4"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <StatusBadge status={t.priority} />
                        <span className="font-semibold text-[var(--ink-muted)] tabular-nums">
                          {t.subjectId?.code || 'Study'} · {t.minutes} min · {t.date}
                        </span>
                      </div>
                      <h3 className="mt-1.5 font-display text-sm font-bold">{t.title}</h3>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{t.reason}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {t.status !== 'Started' && (
                          <button
                            type="button"
                            onClick={() => taskMut.mutate({ id: t._id, status: 'Started' })}
                            className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold"
                          >
                            <Play className="h-3.5 w-3.5" /> Start
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => taskMut.mutate({ id: t._id, status: 'Completed' })}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Mark Complete
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          {/* Summary KPIs */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-[var(--ink-muted)]">Total Subjects</div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums">{subjects.length}</div>
                <div className="text-xs text-[var(--ink-muted)]">
                  {subjects.reduce((a, s) => a + (s.credits || 3), 0)} credits enrolled
                </div>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-blue-600">
                <BookOpen className="h-5 w-5" />
              </div>
            </Card>

            <Card className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-[var(--ink-muted)]">Average Internal Marks</div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {avgInternal !== null ? `${avgInternal}%` : '—'}
                </div>
                <div className="text-xs text-emerald-700 dark:text-emerald-300">Live academic record mean</div>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-violet-600">
                <TrendingUp className="h-5 w-5" />
              </div>
            </Card>

            <Card className="flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-[var(--ink-muted)]">Overall Attendance</div>
                <div className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {overallAtt !== null ? `${overallAtt}%` : '—'}
                </div>
                <div className="text-xs text-amber-700 dark:text-amber-300">
                  {lowAttSubjects.length > 0
                    ? `${lowAttSubjects.length} subject${lowAttSubjects.length > 1 ? 's' : ''} below ${attThreshold}%`
                    : `All subjects above ${attThreshold}%`}
                </div>
              </div>
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-cyan-600">
                <Flame className="h-5 w-5" />
              </div>
            </Card>
          </div>

          {/* Subjects + Semester Trend */}
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-bold">Strong & Support Subjects</h2>
                  <p className="text-xs text-[var(--ink-muted)]">Weighted score from internal, assignment & previous</p>
                </div>
                <Link to="/student/analysis" className="text-xs font-semibold text-[#0058BE] hover:underline dark:text-blue-400">
                  Analyze →
                </Link>
              </div>
              <div className="mt-4 space-y-2.5">
                {highlightSubjects.map((s) => (
                  <div
                    key={s.subjectId}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--surface-subtle)] p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">
                        {s.code} · {s.name}
                      </div>
                      <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                        Score {s.score ?? '—'} ·{' '}
                        {s.prediction ? `Predicted ${s.prediction.lower}–${s.prediction.upper}` : 'No prediction yet'}
                      </div>
                    </div>
                    <StatusBadge status={s.prediction?.category === 'At Risk' ? 'At Risk' : s.status} />
                  </div>
                ))}
              </div>
            </Card>

            <Card className="lg:col-span-7">
              <h2 className="font-display text-lg font-bold">Semester Progress Trend (Marks %)</h2>
              <p className="text-xs text-[var(--ink-muted)]">Units: Average marks (0–100) across semesters</p>
              <div className="mt-3 h-56 w-full">
                {trendData.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(val) => [`${val}%`, 'Average']} />
                      <Legend />
                      <Line type="monotone" dataKey="actual" name="Actual Avg" stroke="#2170E4" strokeWidth={3} dot={{ r: 4 }} />
                      <Line type="monotone" dataKey="predicted" name="Predicted" stroke="#8B5CF6" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 5 }} />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-center justify-center text-sm text-[var(--ink-muted)]">
                    Need recorded semesters to display progress chart.
                  </div>
                )}
              </div>
              <p className="mt-2 text-xs text-[var(--ink-muted)]">
                Text summary:{' '}
                {trendData.length >= 2
                  ? `Average moved from ${trendData[0].actual}% in ${trendData[0].name} to ${trendData[trendData.length - 1].actual}% in ${trendData[trendData.length - 1].name}.`
                  : 'Complete another semester to compare multi-period growth.'}
              </p>
            </Card>
          </div>

          {/* Recent prediction & study history */}
          <Card opaque>
            <h2 className="font-display text-lg font-bold">Recent Prediction & Activity History</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                    <th className="py-2.5 pr-4 font-semibold">Date</th>
                    <th className="py-2.5 pr-4 font-semibold">Event</th>
                    <th className="py-2.5 pr-4 font-semibold">Category</th>
                    <th className="py-2.5 text-right font-semibold">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {predictions.slice(0, 5).map((p) => (
                    <tr key={p._id}>
                      <td className="py-2.5 pr-4 text-xs text-[var(--ink-muted)] tabular-nums">
                        {new Date(p.predictedAt).toLocaleDateString()}
                      </td>
                      <td className="py-2.5 pr-4 font-medium">
                        Prediction saved ({p.modelVersion})
                      </td>
                      <td className="py-2.5 pr-4">
                        <StatusBadge status={p.category} />
                      </td>
                      <td className="py-2.5 text-right font-semibold tabular-nums">
                        {p.predicted} marks ({p.lower}–{p.upper})
                      </td>
                    </tr>
                  ))}
                  {predictions.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-sm text-[var(--ink-muted)]">
                        <Gauge className="mx-auto mb-1 h-5 w-5 opacity-60" /> No predictions saved yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs text-[var(--ink-muted)]">
              <Calendar className="h-3.5 w-3.5" /> Study logs recorded: {studyLogsQ.data?.items?.length || 0} sessions ({studyLogsQ.data?.totalHours || 0} hrs total)
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
