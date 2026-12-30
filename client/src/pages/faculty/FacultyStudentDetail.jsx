import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, MessageSquarePlus } from 'lucide-react';
import { api, downloadBlob, extractErrorMessage } from '../../services/api';
import { Card, ErrorState, LoadingState, StatusBadge } from '../../components/ui/Primitives';

export function FacultyStudentDetail() {
  const { id } = useParams();
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const [suggestedTaskTitle, setSuggestedTaskTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [msg, setMsg] = useState('');

  const detailQ = useQuery({
    queryKey: ['student-detail', id],
    queryFn: async () => (await api.get(`/students/${id}`)).data,
  });

  const noteMut = useMutation({
    mutationFn: async (payload) => (await api.post(`/students/${id}/notes`, payload)).data,
    onSuccess: () => {
      setNote('');
      setSuggestedTaskTitle('');
      setMsg('Private support note saved (visible to authorized staff only).');
      qc.invalidateQueries({ queryKey: ['student-detail', id] });
    },
    onError: (err) => setMsg(extractErrorMessage(err)),
  });

  if (detailQ.isLoading) return <LoadingState label="Loading student detail..." />;
  if (detailQ.isError) return <ErrorState message="Could not load student record or access denied." />;

  const { student, subjects, notes } = detailQ.data;
  const activeSubj = subjectId || subjects[0]?.subjectId || '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/faculty/students" className="inline-flex items-center gap-1 text-xs font-semibold text-[#0058BE] hover:underline dark:text-blue-400">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Student List
          </Link>
          <h1 className="mt-1 font-display text-2xl font-bold">{student.name}</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            {student.profile?.registerNo} · {student.profile?.classId?.name} · {student.email}
          </p>
        </div>
        <button
          type="button"
          onClick={() => downloadBlob(`/reports/students/${id}`, `SPPRS_Report_${student.profile?.registerNo || id}.pdf`)}
          className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold"
        >
          <Download className="h-4 w-4" /> Download PDF Report
        </button>
      </div>

      <Card opaque>
        <h2 className="font-display text-lg font-bold">Subject Performance & Estimates</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                <th className="py-2 pr-3 font-semibold">Subject</th>
                <th className="py-2 px-2 text-right font-semibold">Internal</th>
                <th className="py-2 px-2 text-right font-semibold">Assignment</th>
                <th className="py-2 px-2 text-right font-semibold">Attendance</th>
                <th className="py-2 px-2 text-right font-semibold">Predicted</th>
                <th className="py-2 pl-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
              {subjects.map((s) => (
                <tr key={s.subjectId}>
                  <td className="py-2.5 pr-3 font-medium">{s.code} · {s.name}</td>
                  <td className="py-2.5 px-2 text-right">{s.internal ?? '—'}</td>
                  <td className="py-2.5 px-2 text-right">{s.assignment ?? '—'}</td>
                  <td className={`py-2.5 px-2 text-right ${s.attendancePct !== null && s.attendancePct < 75 ? 'font-semibold text-rose-600' : ''}`}>
                    {s.attendancePct !== null ? `${s.attendancePct}%` : '—'}
                  </td>
                  <td className="py-2.5 px-2 text-right font-semibold">
                    {s.prediction ? `${s.prediction.predicted} (${s.prediction.lower}–${s.prediction.upper})` : '—'}
                  </td>
                  <td className="py-2.5 pl-3">
                    <StatusBadge status={s.prediction?.category === 'At Risk' ? 'At Risk' : s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card opaque className="lg:col-span-5">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-5 w-5 text-violet-600" />
            <h2 className="font-display text-lg font-bold">Add Private Note / Suggest Task</h2>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Notes are visible only to authorized faculty and administrators (UC-11).
          </p>
          {msg && (
            <div className="mt-3 rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-xs font-medium">
              {msg}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              noteMut.mutate({ note, suggestedTaskTitle, subjectId: activeSubj });
            }}
            className="mt-4 space-y-3"
          >
            <div>
              <label className="mb-1 block text-xs font-semibold">Private Advisor Note</label>
              <textarea
                rows={3}
                required
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Observations, support session summary..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Optional Suggested Task for Student</label>
              <input
                value={suggestedTaskTitle}
                onChange={(e) => setSuggestedTaskTitle(e.target.value)}
                placeholder="e.g., Complete Eigenvalues Practice Set"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
              />
            </div>
            {suggestedTaskTitle && (
              <select
                value={activeSubj}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-sm"
              >
                {subjects.map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>{s.code} · {s.name}</option>
                ))}
              </select>
            )}
            <button type="submit" disabled={noteMut.isPending} className="btn-primary w-full py-2.5 text-sm font-semibold">
              Add Private Note
            </button>
          </form>
        </Card>

        <Card opaque className="lg:col-span-7">
          <h2 className="font-display text-lg font-bold">Staff Support Notes History</h2>
          <div className="mt-3 space-y-3">
            {(!notes || notes.length === 0) ? (
              <p className="text-sm text-[var(--ink-muted)]">No advisor notes recorded yet.</p>
            ) : (
              notes.map((n) => (
                <div key={n._id} className="rounded-2xl bg-[var(--surface-subtle)] p-4">
                  <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                    <span className="font-semibold text-[var(--ink)]">{n.authorId?.name || 'Staff'}</span>
                    <span>{new Date(n.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="mt-1.5 text-sm">{n.note}</p>
                  {n.suggestedTaskTitle && (
                    <div className="mt-2 text-xs font-semibold text-[#0058BE] dark:text-blue-400">
                      Suggested task: {n.suggestedTaskTitle}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
