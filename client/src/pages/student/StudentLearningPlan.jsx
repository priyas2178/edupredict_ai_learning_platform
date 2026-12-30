import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarCheck2,
  CheckCircle2,
  ExternalLink,
  Flag,
  Play,
  RefreshCw,
  SkipForward,
} from 'lucide-react';
import { api } from '../../services/api';
import { Card, EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/ui/Primitives';

export function StudentLearningPlan() {
  const qc = useQueryClient();
  const [filter, setFilter] = useState('all');
  const [reportNotice, setReportNotice] = useState('');

  const recsQ = useQuery({
    queryKey: ['recommendations'],
    queryFn: async () => (await api.get('/recommendations')).data,
  });

  const planQ = useQuery({
    queryKey: ['study-plans'],
    queryFn: async () => (await api.get('/study-plans')).data,
  });

  const taskMut = useMutation({
    mutationFn: async ({ id, status }) => (await api.patch(`/tasks/${id}`, { status })).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['study-plans'] });
      qc.invalidateQueries({ queryKey: ['recommendations'] });
      qc.invalidateQueries({ queryKey: ['achievements'] });
    },
  });

  const regenMut = useMutation({
    mutationFn: async () => (await api.post('/study-plans/regenerate')).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['study-plans'] });
      qc.invalidateQueries({ queryKey: ['recommendations'] });
    },
  });

  const reportMut = useMutation({
    mutationFn: async (resourceId) =>
      (await api.patch(`/resources/${resourceId}`, { reportedBroken: true })).data,
    onSuccess: () => setReportNotice('Resource link flagged for faculty review. Thank you!'),
  });

  if (planQ.isLoading || recsQ.isLoading) return <LoadingState label="Building your personalized learning plan..." />;
  if (planQ.isError) return <ErrorState message="Could not load learning plan." onRetry={() => planQ.refetch()} />;

  const plan = planQ.data?.activePlan;
  const tasks = planQ.data?.tasks || [];
  const recs = recsQ.data?.items || [];

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'high') return t.priority === 'High';
    if (filter === 'revision') return t.isRevision;
    return true;
  });

  // Group by date for weekly calendar
  const byDate = new Map();
  for (const t of tasks) {
    if (!byDate.has(t.date)) byDate.set(t.date, []);
    byDate.get(t.date).push(t);
  }
  const calendarDays = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Personalized Learning Plan</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Rule-based recommendations scheduled within your available daily hours (25–50 min sessions).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 tabular-nums">
            <CheckCircle2 className="h-3.5 w-3.5" /> {plan?.completion ?? 0}% weekly plan completed
          </span>
          <button
            type="button"
            onClick={() => regenMut.mutate()}
            disabled={regenMut.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${regenMut.isPending ? 'animate-spin' : ''}`} /> Refresh Plan
          </button>
        </div>
      </div>

      {reportNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {reportNotice}
        </div>
      )}

      {tasks.length === 0 && recs.length === 0 ? (
        <EmptyState
          icon={CalendarCheck2}
          title="No recommendations yet"
          description="Set your available daily study hours in Profile and ensure marks are entered to generate a weekly plan."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">Study Tasks & Recommendations</h2>
              <div className="flex gap-1.5">
                {[
                  { key: 'all', label: `All (${tasks.length})` },
                  { key: 'high', label: 'High Priority' },
                  { key: 'revision', label: 'Spaced Revision' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setFilter(tab.key)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                      filter === tab.key
                        ? 'bg-[#0058BE] text-white'
                        : 'border border-[var(--border-subtle)] bg-[var(--surface-opaque)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {filteredTasks.map((t) => {
                const resDoc = t.recommendationId?.resourceId;
                return (
                  <Card key={t._id} className="flex flex-col justify-between p-4">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0058BE] dark:text-blue-400">
                          {t.subjectId?.code || 'Study'} {t.isRevision ? `· ${t.revisionDay}d Revision` : ''}
                        </span>
                        <StatusBadge status={t.status === 'Completed' ? 'Completed' : t.priority} />
                      </div>
                      <h3 className="mt-2 font-display text-sm font-bold">{t.title}</h3>
                      <p className="mt-1 text-xs text-[var(--ink-muted)]">{t.reason}</p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px] font-medium">
                        <span className="rounded-lg bg-[var(--surface-subtle)] px-2 py-0.5 tabular-nums">
                          {t.minutes} min
                        </span>
                        <span className="rounded-lg bg-[var(--surface-subtle)] px-2 py-0.5 tabular-nums">
                          {t.date}
                        </span>
                        <span className="rounded-lg bg-[var(--surface-subtle)] px-2 py-0.5">
                          {t.status}
                        </span>
                      </div>
                      {resDoc?.url && (
                        <div className="mt-2.5 flex items-center gap-3 text-xs">
                          <a
                            href={resDoc.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#0058BE] hover:underline dark:text-blue-400"
                          >
                            Open resource <ExternalLink className="h-3 w-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => reportMut.mutate(resDoc._id)}
                            className="inline-flex items-center gap-1 text-[var(--ink-muted)] hover:text-rose-600"
                          >
                            <Flag className="h-3 w-3" /> Report broken link
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {t.status !== 'Completed' && (
                        <>
                          {t.status !== 'Started' && (
                            <button
                              type="button"
                              onClick={() => taskMut.mutate({ id: t._id, status: 'Started' })}
                              className="btn-primary inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold"
                            >
                              <Play className="h-3 w-3" /> Start
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => taskMut.mutate({ id: t._id, status: 'Completed' })}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
                          >
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Complete
                          </button>
                          <button
                            type="button"
                            onClick={() => taskMut.mutate({ id: t._id, status: 'Skipped' })}
                            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]"
                          >
                            <SkipForward className="h-3 w-3" /> Skip
                          </button>
                        </>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-5">
            <Card opaque>
              <h2 className="font-display text-lg font-bold">Weekly Study Calendar</h2>
              <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                Budget: {plan?.availableHours ?? 0} hrs available this week
              </p>
              <div className="mt-3 space-y-2">
                {calendarDays.map(([date, dayTasks]) => {
                  const mins = dayTasks.reduce((a, b) => a + b.minutes, 0);
                  const subjCodes = [...new Set(dayTasks.map((d) => d.subjectId?.code || 'Study'))].join(' + ');
                  return (
                    <div key={date} className="flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-2.5 text-xs">
                      <div>
                        <div className="font-semibold tabular-nums">{date}</div>
                        <div className="text-[var(--ink-muted)]">{subjCodes}</div>
                      </div>
                      <span className="font-bold tabular-nums">{(mins / 60).toFixed(1)} hrs</span>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card opaque>
              <h2 className="font-display text-lg font-bold">Completed History</h2>
              <div className="mt-3 space-y-2">
                {recs.filter((r) => r.status === 'Completed').slice(0, 6).map((r) => (
                  <div key={r._id} className="flex items-start gap-2 text-xs">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{r.title}</span>
                  </div>
                ))}
                {recs.filter((r) => r.status === 'Completed').length === 0 && (
                  <p className="text-xs text-[var(--ink-muted)]">Complete a task to schedule 1d/3d/7d spaced revisions automatically.</p>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
