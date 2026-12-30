import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Legend,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, BarChart3 } from 'lucide-react';
import { useAuth } from '../../hooks/AuthContext';
import { api } from '../../services/api';
import { Card, EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/ui/Primitives';

export function StudentSubjectAnalysis() {
  const { user } = useAuth();
  const [selectedCode, setSelectedCode] = useState('');

  const detailQ = useQuery({
    queryKey: ['student-detail', user?.id],
    queryFn: async () => (await api.get(`/students/${user.id}`)).data,
    enabled: Boolean(user?.id),
  });

  if (detailQ.isLoading) return <LoadingState label="Analyzing your subjects..." />;
  if (detailQ.isError) return <ErrorState message="Could not load subject analysis." onRetry={() => detailQ.refetch()} />;

  const subjects = detailQ.data?.subjects || [];
  if (subjects.length === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No subjects enrolled"
        description="Once you are enrolled in subjects, radar and component comparison charts will appear here."
      />
    );
  }

  const radarData = subjects.map((s) => ({
    subject: s.code,
    current: s.score ?? 0,
    target: 75,
  }));

  const barData = subjects.map((s) => ({
    subject: s.code,
    internal: s.internal ?? 0,
    assignment: s.assignment ?? 0,
    attendance: s.attendancePct ?? 0,
  }));

  const active = subjects.find((s) => s.code === selectedCode) || subjects[0];
  const aboveTarget = subjects.filter((s) => (s.score ?? 0) >= 75).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Subject Analysis</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Compare strengths across all {subjects.length} enrolled subjects against the 75% target benchmark.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <h2 className="font-display text-lg font-bold">Subject Strength Radar</h2>
          <p className="text-xs text-[var(--ink-muted)]">Composite score (%) vs. 75% target</p>
          <div className="mt-2 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData}>
                <PolarGrid />
                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 12 }} />
                <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                <Radar name="Current (%)" dataKey="current" stroke="#2170E4" fill="#3B82F6" fillOpacity={0.35} />
                <Radar name="Target (75%)" dataKey="target" stroke="#8B5CF6" fill="none" strokeDasharray="4 4" />
                <Tooltip />
                <Legend />
              </RadarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 rounded-xl bg-[var(--surface-subtle)] p-3 text-xs text-[var(--ink-muted)]">
            Text summary: You exceed the 75% target in {aboveTarget} of {subjects.length} subjects.
          </p>
        </Card>

        <Card className="lg:col-span-6">
          <h2 className="font-display text-lg font-bold">Component Breakdown by Subject</h2>
          <p className="text-xs text-[var(--ink-muted)]">Internal marks, assignment score & attendance (%)</p>
          <div className="mt-2 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="subject" tick={{ fontSize: 12 }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="internal" name="Internal" fill="#2170E4" radius={[6, 6, 0, 0]} />
                <Bar dataKey="assignment" name="Assignment" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                <Bar dataKey="attendance" name="Attendance" fill="#06B6D4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 rounded-xl bg-[var(--surface-subtle)] p-3 text-xs text-[var(--ink-muted)]">
            Text summary: Comparing internal marks against assignments highlights where timed exam practice helps most.
          </p>
        </Card>
      </div>

      <Card opaque>
        <h2 className="font-display text-lg font-bold">Per-Subject Drill-Down</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {subjects.map((s) => (
            <button
              key={s.subjectId}
              type="button"
              onClick={() => setSelectedCode(s.code)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active.code === s.code
                  ? 'bg-[#0058BE] text-white'
                  : 'border border-[var(--border-subtle)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              {s.code} · {s.name}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          <div className="rounded-2xl bg-[var(--surface-subtle)] p-4">
            <div className="text-xs text-[var(--ink-muted)]">Predicted Final (Est.)</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums">
              {active.prediction ? active.prediction.predicted : '—'}
            </div>
            {active.prediction && (
              <div className="text-xs text-[var(--ink-muted)] tabular-nums">
                Range {active.prediction.lower}–{active.prediction.upper}
              </div>
            )}
          </div>
          <div className="rounded-2xl bg-[var(--surface-subtle)] p-4">
            <div className="text-xs text-[var(--ink-muted)]">Attendance Rate</div>
            <div className={`mt-1 font-display text-2xl font-bold tabular-nums ${active.attendancePct !== null && active.attendancePct < 75 ? 'text-rose-600 dark:text-rose-400' : ''}`}>
              {active.attendancePct !== null ? `${active.attendancePct}%` : '—'}
            </div>
            <div className="text-xs text-[var(--ink-muted)] tabular-nums">
              {active.attended}/{active.held} classes
            </div>
          </div>
          <div className="rounded-2xl bg-[var(--surface-subtle)] p-4">
            <div className="text-xs text-[var(--ink-muted)]">Weighted Score</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums">{active.score ?? '—'}</div>
            <div className="mt-1"><StatusBadge status={active.status} /></div>
          </div>
          <div className="flex flex-col justify-between rounded-2xl bg-[var(--surface-subtle)] p-4">
            <div className="text-xs text-[var(--ink-muted)]">Recommended Action</div>
            <Link
              to="/student/learning-plan"
              className="btn-primary mt-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold"
            >
              Open Practice Plan <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}
