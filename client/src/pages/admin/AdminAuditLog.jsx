import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { api } from '../../services/api';
import { Card, EmptyState, ErrorState, LoadingState } from '../../components/ui/Primitives';

export function AdminAuditLog() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [entity, setEntity] = useState('');

  const logsQ = useQuery({
    queryKey: ['audit-logs', from, to, entity],
    queryFn: async () =>
      (await api.get('/audit-logs', { params: { from: from || undefined, to: to || undefined, entity: entity || undefined, limit: 50 } }))
        .data,
  });

  if (logsQ.isLoading) return <LoadingState label="Loading immutable audit log..." />;
  if (logsQ.isError) return <ErrorState message="Could not load audit log." onRetry={() => logsQ.refetch()} />;

  const items = logsQ.data?.items || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Audit Log (Append-Only)</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Every mark change, CSV import, threshold edit, account action, and model activation is permanently logged (BR-7, FR-ADM-11).
        </p>
      </div>

      <Card opaque>
        <div className="flex flex-wrap gap-3">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" aria-label="To date" />
          <select value={entity} onChange={(e) => setEntity(e.target.value)} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-xs" aria-label="Filter entity">
            <option value="">All Entities</option>
            <option value="AcademicRecord">AcademicRecord</option>
            <option value="Attendance">Attendance</option>
            <option value="User">User</option>
            <option value="MLModel">MLModel</option>
            <option value="Setting">Setting</option>
          </select>
        </div>

        {items.length === 0 ? (
          <div className="mt-4">
            <EmptyState icon={FileText} title="No matching audit entries" description="Adjust filters to inspect other events." />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-muted)]">
                  <th className="py-2 pr-3 font-semibold">Timestamp</th>
                  <th className="py-2 pr-3 font-semibold">Actor</th>
                  <th className="py-2 pr-3 font-semibold">Action</th>
                  <th className="py-2 pr-3 font-semibold">Entity</th>
                  <th className="py-2 pr-3 font-semibold">Old Value</th>
                  <th className="py-2 font-semibold">New Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                {items.map((row) => (
                  <tr key={row._id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-[var(--ink-muted)]">
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold">
                      {row.actorId?.name || 'System'}
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{row.action}</td>
                    <td className="py-2.5 pr-3">{row.entity}</td>
                    <td className="py-2.5 pr-3 max-w-[180px] truncate text-[var(--ink-muted)]">
                      {row.oldValue ? JSON.stringify(row.oldValue) : '—'}
                    </td>
                    <td className="py-2.5 max-w-[200px] truncate">
                      {row.newValue ? JSON.stringify(row.newValue) : '—'}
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
