import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Users } from 'lucide-react';
import { api } from '../../services/api';
import { Card, EmptyState, ErrorState, LoadingState, StatusBadge } from '../../components/ui/Primitives';

export function FacultyStudents() {
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('search') || '');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const studentsQ = useQuery({
    queryKey: ['faculty-students', search, status, page],
    queryFn: async () =>
      (await api.get('/students', { params: { search, status, page, limit: 15 } })).data,
  });

  if (studentsQ.isLoading) return <LoadingState label="Loading assigned students..." />;
  if (studentsQ.isError) return <ErrorState message="Could not load student list." onRetry={() => studentsQ.refetch()} />;

  const items = studentsQ.data?.items || [];
  const total = studentsQ.data?.total || 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Assigned Students</h1>
        <p className="text-sm text-[var(--ink-muted)]">Search by name or register number, filter by support status.</p>
      </div>

      <Card opaque>
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name or register number..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3.5 py-2 text-sm"
            aria-label="Filter by support status"
          >
            <option value="">All Students</option>
            <option value="support">Needs Support Only</option>
          </select>
        </div>

        {items.length === 0 ? (
          <div className="mt-4">
            <EmptyState icon={Users} title="No matches found" description="Try adjusting your search query or filter." />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                  <th className="py-2.5 pr-3 font-semibold">Student</th>
                  <th className="py-2.5 pr-3 font-semibold">Class</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Avg Internal</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Attendance</th>
                  <th className="py-2.5 px-2 text-right font-semibold">Predicted</th>
                  <th className="py-2.5 px-3 font-semibold">Category</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                {items.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pr-3">
                      <div className="font-semibold">{s.name}</div>
                      <div className="text-xs text-[var(--ink-muted)]">{s.registerNo}</div>
                    </td>
                    <td className="py-3 pr-3 text-xs">{s.className}</td>
                    <td className="py-3 px-2 text-right">{s.avgInternal ?? '—'}</td>
                    <td className={`py-3 px-2 text-right font-semibold ${s.attendancePct !== null && s.attendancePct < 75 ? 'text-rose-600' : ''}`}>
                      {s.attendancePct !== null ? `${s.attendancePct}%` : '—'}
                    </td>
                    <td className="py-3 px-2 text-right font-semibold">{s.avgPredicted ?? '—'}</td>
                    <td className="py-3 px-3"><StatusBadge status={s.category} /></td>
                    <td className="py-3 pl-3 text-right">
                      <Link
                        to={`/faculty/students/${s.id}`}
                        className="btn-primary inline-flex px-3 py-1.5 text-xs font-semibold"
                      >
                        View Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > 15 && (
          <div className="mt-4 flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>Showing page {page} of {Math.ceil(total / 15)}</span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 disabled:opacity-50"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page * 15 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
