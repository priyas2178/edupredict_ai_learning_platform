import React from 'react';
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
} from 'recharts';
import { Download, TrendingUp } from 'lucide-react';
import { useAuth } from '../../hooks/AuthContext';
import { api, downloadBlob } from '../../services/api';
import { Card, EmptyState, ErrorState, LoadingState, SyntheticNotice } from '../../components/ui/Primitives';

export function StudentProgress() {
  const { user } = useAuth();
  const detailQ = useQuery({
    queryKey: ['student-detail', user?.id],
    queryFn: async () => (await api.get(`/students/${user.id}`)).data,
    enabled: Boolean(user?.id),
  });
  const predQ = useQuery({
    queryKey: ['predictions'],
    queryFn: async () => (await api.get('/predictions')).data,
  });

  if (detailQ.isLoading) return <LoadingState label="Loading progress reports..." />;
  if (detailQ.isError) return <ErrorState message="Could not load progress data." onRetry={() => detailQ.refetch()} />;

  const records = detailQ.data?.records || [];
  const semMap = new Map();
  for (const r of records) {
    const num = r.semesterId?.number;
    const val = typeof r.final === 'number' ? r.final : r.internal;
    if (!num || typeof val !== 'number') continue;
    if (!semMap.has(num)) semMap.set(num, []);
    semMap.get(num).push(val);
  }
  const chartData = [...semMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([num, vals]) => ({
      name: `Sem ${num}`,
      average: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)),
    }));

  const delta =
    chartData.length >= 2
      ? (chartData[chartData.length - 1].average - chartData[0].average).toFixed(1)
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Progress & Reports</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Compare semester performance over time and download your official PDF summary report.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadBlob(`/reports/students/${user.id}`, `SPPRS_Report_${user?.profile?.registerNo || 'me'}.pdf`)
          }
          className="btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold"
        >
          <Download className="h-4 w-4" /> Download PDF Report
        </button>
      </div>

      <SyntheticNotice dataSource={predQ.data?.overall?.dataSource || predQ.data?.mlHealth?.data_source || 'synthetic'} />

      {chartData.length < 2 ? (
        <EmptyState
          icon={TrendingUp}
          title="Needs two periods to compare"
          description="At least two semesters with recorded marks are required to show semester-over-semester growth trends. You can still download your current PDF report above."
        />
      ) : (
        <Card opaque>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold">Semester-by-Semester Average</h2>
              <p className="text-xs text-[var(--ink-muted)]">Units: Marks average (0–100)</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums ${Number(delta) >= 0 ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-50 text-amber-800'}`}>
              {Number(delta) >= 0 ? `+${delta}` : delta} pts overall change
            </span>
          </div>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="name" />
                <YAxis domain={[0, 100]} unit="%" />
                <Tooltip formatter={(val) => [`${val}%`, 'Average']} />
                <Legend />
                <Bar dataKey="average" name="Semester Average (%)" fill="#2170E4" radius={[10, 10, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 rounded-xl bg-[var(--surface-subtle)] p-3 text-xs text-[var(--ink-muted)]">
            Text summary: Across {chartData.length} recorded periods, your average changed from{' '}
            {chartData[0].average}% ({chartData[0].name}) to {chartData[chartData.length - 1].average}% ({chartData[chartData.length - 1].name}).
          </p>
        </Card>
      )}
    </div>
  );
}
