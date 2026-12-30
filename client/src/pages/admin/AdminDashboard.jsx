import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  LineChart,
  Line,
} from 'recharts';
import { Cpu, Download, Users } from 'lucide-react';
import { api, downloadBlob } from '../../services/api';
import { Card, ErrorState, LoadingState, SyntheticNotice } from '../../components/ui/Primitives';

export function AdminDashboard() {
  const [semesterId, setSemesterId] = useState('');
  const [classId, setClassId] = useState('');

  const analyticsQ = useQuery({
    queryKey: ['analytics', 'admin', semesterId, classId],
    queryFn: async () =>
      (await api.get('/analytics', { params: { semesterId: semesterId || undefined, classId: classId || undefined } }))
        .data,
  });

  if (analyticsQ.isLoading) return <LoadingState label="Loading institution analytics..." />;
  if (analyticsQ.isError) return <ErrorState message="Could not load institution analytics." onRetry={() => analyticsQ.refetch()} />;

  const { totals, distribution, subjectAverages, semesterTrends, filters, mlHealth } = analyticsQ.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">Institution Performance</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Live database summaries across departments, classes, and active ML predictions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={semesterId}
            onChange={(e) => setSemesterId(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-xs font-semibold"
          >
            <option value="">Current Semester</option>
            {(filters?.semesters || []).map((s) => (
              <option key={s._id} value={s._id}>Sem {s.number} ({s.academicYear})</option>
            ))}
          </select>
          <select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-xs font-semibold"
          >
            <option value="">All Classes</option>
            {(filters?.classes || []).map((c) => (
              <option key={c._id} value={c._id}>{c.department ? `${c.department} · ${c.name}` : c.name}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => downloadBlob('/reports/summary.csv', 'SPPRS_Summary_Export.csv')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
          <Link to="/admin/models" className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold">
            <Cpu className="h-4 w-4" /> Retrain Model
          </Link>
        </div>
      </div>

      <SyntheticNotice dataSource={mlHealth?.data_source || 'synthetic'} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <div className="text-xs font-semibold text-[var(--ink-muted)]">Active Students</div>
          <div className="mt-1 font-display text-3xl font-bold tabular-nums">{totals.students}</div>
        </Card>
        <Card>
          <div className="text-xs font-semibold text-[var(--ink-muted)]">Faculty Members</div>
          <div className="mt-1 font-display text-3xl font-bold tabular-nums">{totals.faculty}</div>
        </Card>
        <Card>
          <div className="text-xs font-semibold text-[var(--ink-muted)]">Active Subjects</div>
          <div className="mt-1 font-display text-3xl font-bold tabular-nums">{totals.subjects}</div>
        </Card>
        <Card>
          <div className="text-xs font-semibold text-[var(--ink-muted)]">Records Complete</div>
          <div className="mt-1 font-display text-3xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {totals.recordsVerifiedPct}%
          </div>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card opaque className="lg:col-span-8">
          <h2 className="font-display text-lg font-bold">Subject Averages: Internal vs. Predicted Final</h2>
          <p className="text-xs text-[var(--ink-muted)]">Units: Mean marks (0–100)</p>
          <div className="mt-3 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={subjectAverages} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="code" />
                <YAxis domain={[0, 100]} />
                <Tooltip />
                <Legend />
                <Bar dataKey="internalAvg" name="Internal Avg" fill="#2170E4" radius={[6, 6, 0, 0]} />
                <Bar dataKey="predictedAvg" name="Predicted Avg" fill="#06B6D4" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card opaque className="lg:col-span-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">Active ML Service</h2>
              <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${mlHealth?.online ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                {mlHealth?.online ? 'Online' : 'Offline Fallback'}
              </span>
            </div>
            <div className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-2">
                <span className="text-[var(--ink-muted)]">Active Version</span>
                <span className="font-bold">{mlHealth?.active_version || 'Offline (cached)'}</span>
              </div>
              <div className="flex justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-2">
                <span className="text-[var(--ink-muted)]">Students Flagged</span>
                <span className="font-bold text-rose-600 tabular-nums">{totals.supportCount}</span>
              </div>
              <div className="rounded-xl bg-[var(--surface-subtle)] p-3 text-xs space-y-1 tabular-nums">
                <div className="font-semibold flex items-center gap-1.5"><Users className="h-3.5 w-3.5" /> Distribution</div>
                <div>Excellent: {distribution.Excellent || 0} · Good: {distribution.Good || 0}</div>
                <div>Average: {distribution.Average || 0} · At Risk: {distribution['At Risk'] || 0}</div>
              </div>
            </div>
          </div>
          <Link to="/admin/models" className="btn-primary mt-4 py-2 text-center text-xs font-semibold">
            Open Model Comparison
          </Link>
        </Card>
      </div>

      <Card opaque>
        <h2 className="font-display text-lg font-bold">Semester Performance Trends</h2>
        <div className="mt-3 h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={semesterTrends} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
              <XAxis dataKey="label" />
              <YAxis domain={[0, 100]} unit="%" />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="average" name="Institution Avg (%)" stroke="#8B5CF6" strokeWidth={3} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Card>
    </div>
  );
}
