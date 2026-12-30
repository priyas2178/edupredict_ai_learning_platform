import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Clock, Plus } from 'lucide-react';
import { api, extractErrorMessage, extractFieldErrors } from '../../services/api';
import { useAuth } from '../../hooks/AuthContext';
import { Card, EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/ui/Primitives';

export function StudentAcademics() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [selectedSem, setSelectedSem] = useState('all');
  const [form, setForm] = useState({
    subjectId: '',
    date: new Date().toISOString().slice(0, 10),
    hours: '2.0',
    notes: '',
  });
  const [errMsg, setErrMsg] = useState('');
  const [fieldErrs, setFieldErrs] = useState({});
  const [okMsg, setOkMsg] = useState('');

  const recordsQ = useQuery({
    queryKey: ['records', 'student'],
    queryFn: async () => (await api.get('/records')).data,
  });

  const logsQ = useQuery({
    queryKey: ['study-logs'],
    queryFn: async () => (await api.get('/study-logs')).data,
  });

  const logMut = useMutation({
    mutationFn: async (payload) => (await api.post('/study-logs', payload)).data,
    onSuccess: () => {
      setOkMsg('Study hours logged successfully. Your average and plan have been refreshed.');
      setErrMsg('');
      setFieldErrs({});
      qc.invalidateQueries({ queryKey: ['study-logs'] });
      qc.invalidateQueries({ queryKey: ['student-detail', user?.id] });
      qc.invalidateQueries({ queryKey: ['achievements'] });
    },
    onError: (err) => {
      setOkMsg('');
      setErrMsg(extractErrorMessage(err));
      setFieldErrs(extractFieldErrors(err));
    },
  });

  if (recordsQ.isLoading || logsQ.isLoading) return <LoadingState label="Loading academic records..." />;
  if (recordsQ.isError) return <ErrorState message="Could not load academic records." onRetry={() => recordsQ.refetch()} />;

  const items = recordsQ.data?.items || [];
  const semesters = [...new Map(items.filter((r) => r.semesterId).map((r) => [r.semesterId._id, r.semesterId])).values()];
  const subjects = [...new Map(items.filter((r) => r.subjectId).map((r) => [r.subjectId._id, r.subjectId])).values()];
  const filtered =
    selectedSem === 'all' ? items : items.filter((r) => r.semesterId?._id === selectedSem);

  const activeSubjectId = form.subjectId || subjects[0]?._id || '';

  const handleSubmit = (e) => {
    e.preventDefault();
    logMut.mutate({
      subjectId: activeSubjectId,
      date: form.date,
      hours: Number(form.hours),
      notes: form.notes,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">My Academics & Study Log</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Marks and attendance are read-only (updated by faculty). Log your daily study hours (0–16 hrs/day).
          </p>
        </div>
        <select
          value={selectedSem}
          onChange={(e) => setSelectedSem(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3.5 py-2 text-sm font-medium"
          aria-label="Filter by semester"
        >
          <option value="all">All Semesters</option>
          {semesters.map((sem) => (
            <option key={sem._id} value={sem._id}>
              Semester {sem.number} ({sem.academicYear})
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card opaque className="lg:col-span-8">
          <h2 className="font-display text-lg font-bold">Academic Records (Marks & Attendance)</h2>
          <p className="text-xs text-[var(--ink-muted)]">All marks are out of 100 · Attendance threshold 75%</p>

          {filtered.length === 0 ? (
            <div className="mt-4">
              <EmptyState icon={BookOpen} title="No records yet" description="Faculty have not posted marks for this semester yet." />
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                    <th className="py-2.5 pr-3 font-semibold">Subject</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Internal</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Assignment</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Previous</th>
                    <th className="py-2.5 px-2 text-right font-semibold">Attendance</th>
                    <th className="py-2.5 pl-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                  {filtered.map((r) => (
                    <tr key={r._id}>
                      <td className="py-3 pr-3">
                        <div className="font-semibold">{r.subjectId?.code} · {r.subjectId?.name}</div>
                        <div className="text-[11px] text-[var(--ink-muted)]">Sem {r.semesterId?.number}</div>
                      </td>
                      <td className="py-3 px-2 text-right">{r.internal ?? '—'}</td>
                      <td className="py-3 px-2 text-right">{r.assignment ?? '—'}</td>
                      <td className="py-3 px-2 text-right">{r.previous ?? '—'}</td>
                      <td className={`py-3 px-2 text-right font-semibold ${r.attendancePct !== null && r.attendancePct < 75 ? 'text-rose-600 dark:text-rose-400' : ''}`}>
                        {r.attendancePct !== null ? `${r.attendancePct}%` : '—'}
                      </td>
                      <td className="py-3 pl-3">
                        <StatusBadge status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card opaque className="lg:col-span-4">
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-lg font-bold">Log Study Hours</h2>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">Daily total cannot exceed 16 hours. Future dates are blocked.</p>

          {okMsg && (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              {okMsg}
            </div>
          )}
          {errMsg && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
              {errMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="log-date" className="mb-1 block text-xs font-semibold">Date</label>
              <input
                id="log-date"
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                value={form.date}
                onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
                required
              />
              {fieldErrs.date && <p className="mt-1 text-xs text-rose-600">{fieldErrs.date}</p>}
            </div>

            <div>
              <label htmlFor="log-subj" className="mb-1 block text-xs font-semibold">Subject</label>
              <select
                id="log-subj"
                value={activeSubjectId}
                onChange={(e) => setForm((f) => ({ ...f, subjectId: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-sm"
                required
              >
                {subjects.map((s) => (
                  <option key={s._id} value={s._id}>{s.code} · {s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="log-hours" className="mb-1 block text-xs font-semibold">Hours Studied (0.1–16)</label>
              <input
                id="log-hours"
                type="number"
                step="0.5"
                min="0.1"
                max="16"
                value={form.hours}
                onChange={(e) => setForm((f) => ({ ...f, hours: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm tabular-nums"
                required
              />
              {fieldErrs.hours && <p className="mt-1 text-xs text-rose-600">{fieldErrs.hours}</p>}
            </div>

            <div>
              <label htmlFor="log-notes" className="mb-1 block text-xs font-semibold">Notes (optional)</label>
              <input
                id="log-notes"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Topic reviewed or exercises solved"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={logMut.isPending || subjects.length === 0}
              className="btn-primary flex w-full items-center justify-center gap-1.5 py-2.5 text-sm font-semibold"
            >
              <Plus className="h-4 w-4" /> Save Study Log
            </button>
          </form>
        </Card>
      </div>

      {/* Recent Study Logs */}
      <Card opaque>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">Recent Study Log History</h2>
          <span className="text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
            Total: {logsQ.data?.totalHours ?? 0} hrs · Avg: {logsQ.data?.avgDailyHours ?? 0} hrs/day
          </span>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                <th className="py-2 pr-3 font-semibold">Date</th>
                <th className="py-2 pr-3 font-semibold">Subject</th>
                <th className="py-2 pr-3 font-semibold">Notes</th>
                <th className="py-2 text-right font-semibold">Hours</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
              {(logsQ.data?.items || []).slice(0, 12).map((l) => (
                <tr key={l._id}>
                  <td className="py-2.5 pr-3 text-xs text-[var(--ink-muted)]">{l.date}</td>
                  <td className="py-2.5 pr-3 font-medium">{l.subjectId?.code} · {l.subjectId?.name}</td>
                  <td className="py-2.5 pr-3 text-xs text-[var(--ink-muted)]">{l.notes || '—'}</td>
                  <td className="py-2.5 text-right font-semibold">{l.hours} hrs</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
