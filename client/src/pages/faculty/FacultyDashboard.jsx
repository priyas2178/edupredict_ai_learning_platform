import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, Legend } from 'recharts';
import { AlertCircle, Table2, Upload, Users } from 'lucide-react';
import { api } from '../../services/api';
import { Card, EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/ui/Primitives';

const COLORS = ['#10B981', '#2170E4', '#F59E0B', '#EF4444'];

export function FacultyDashboard() {
  const [semesterId, setSemesterId] = useState('');
  const [classId, setClassId] = useState('');

  const analyticsQ = useQuery({
    queryKey: ['analytics', 'faculty', semesterId, classId],
    queryFn: async () =>
      (await api.get('/analytics', { params: { semesterId: semesterId || undefined, classId: classId || undefined } }))
        .data,
  });

  if (analyticsQ.isLoading) return <LoadingState label="Loading faculty overview..." />;
  if (analyticsQ.isError) return <ErrorState message="Could not load faculty analytics." onRetry={() => analyticsQ.refetch()} />;

  const { totals, distribution, supportStudents, filters } = analyticsQ.data;
  const donutData = [
    { name: 'Excellent', value: distribution.Excellent || 0 },
    { name: 'Good', value: distribution.Good || 0 },
    { name: 'Average', value: distribution.Average || 0 },
    { name: 'At Risk', value: distribution['At Risk'] || 0 },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">Faculty Overview</h1>
          <p className="text-sm text-[var(--ink-muted)] tabular-nums">
            {totals.students} assigned students · {totals.supportCount} flagged for proactive support
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={semesterId}
            onChange={(e) => setSemesterId(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-xs font-semibold"
            aria-label="Filter semester"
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
            aria-label="Filter class"
          >
            <option value="">All Classes</option>
            {(filters?.classes || []).map((c) => (
              <option key={c._id} value={c._id}>{c.department ? `${c.department} · ${c.name}` : c.name}</option>
            ))}
          </select>
          <Link
            to="/faculty/data-entry"
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
          >
            <Table2 className="h-4 w-4" /> Open Marks Grid
          </Link>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-4">
          <Card>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ink-muted)]">Assigned Students</span>
              <Users className="h-5 w-5 text-blue-600" />
            </div>
            <div className="mt-2 font-display text-4xl font-bold tabular-nums">{totals.students}</div>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">Across {totals.subjects} assigned subjects</p>
          </Card>

          <Card>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ink-muted)]">Students Needing Support</span>
              <AlertCircle className="h-5 w-5 text-rose-600" />
            </div>
            <div className="mt-2 font-display text-4xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
              {totals.supportCount}
            </div>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">Flagged by predicted marks, attendance, or drop</p>
          </Card>

          <Link
            to="/faculty/data-entry"
            className="glass-card flex items-center justify-between p-4 text-sm font-semibold hover:bg-[var(--surface-subtle)]"
          >
            <span className="flex items-center gap-2"><Upload className="h-4 w-4 text-blue-600" /> Upload Appendix B CSV</span>
            <span>→</span>
          </Link>
        </div>

        <Card className="lg:col-span-8">
          <h2 className="font-display text-lg font-bold">Cohort Category Distribution</h2>
          <p className="text-xs text-[var(--ink-muted)]">Student count across performance bands</p>
          <div className="mt-2 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={donutData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={86} paddingAngle={3}>
                  {donutData.map((_, idx) => (
                    <Cell key={idx} fill={COLORS[idx]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Text summary: {(distribution.Good || 0) + (distribution.Excellent || 0)} students are currently on track for Good or Excellent, while {totals.supportCount} are flagged for early support.
          </p>
        </Card>
      </div>

      <Card opaque>
        <h2 className="font-display text-lg font-bold">Students Needing Support (Sorted by Urgency)</h2>
        <p className="text-xs text-[var(--ink-muted)]">Flagged by predicted marks &lt; 50, attendance &lt; 75%, or a 15+ mark drop</p>

        {supportStudents.length === 0 ? (
          <div className="mt-4">
            <EmptyState title="No students currently flagged" description="All assigned students are meeting configured performance and attendance thresholds." />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                  <th className="py-2.5 pr-3 font-semibold">Student</th>
                  <th className="py-2.5 pr-3 font-semibold">Subject</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Predicted</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Attendance</th>
                  <th className="py-2.5 px-3 font-semibold">Support Reason</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                {supportStudents.map((s) => (
                  <tr key={`${s.studentId}-${s.subjectCode}`}>
                    <td className="py-3 pr-3">
                      <div className="font-semibold">{s.name}</div>
                      <div className="text-xs text-[var(--ink-muted)]">{s.registerNo}</div>
                    </td>
                    <td className="py-3 pr-3 font-medium">{s.subjectCode}</td>
                    <td className="py-3 px-2 text-right font-semibold">{s.predicted} ({s.lower}–{s.upper})</td>
                    <td className={`py-3 px-2 text-right font-semibold ${s.attendancePct !== null && s.attendancePct < 75 ? 'text-rose-600 dark:text-rose-400' : ''}`}>
                      {s.attendancePct !== null ? `${s.attendancePct}%` : '—'}
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge status="At Risk" text={s.reasons[0] || 'Needs support'} />
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <Link
                        to={`/faculty/students/${s.studentId}`}
                        className="btn-primary inline-flex px-3 py-1.5 text-xs font-semibold"
                      >
                        Open Detail
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
