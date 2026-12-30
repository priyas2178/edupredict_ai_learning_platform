import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, ExternalLink, Flag, Plus } from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import { Card, ErrorState, LoadingState } from '../../components/ui/Primitives';

export function FacultyResources() {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    subjectId: '',
    topic: '',
    level: 'Beginner',
    type: 'tutorial',
    title: '',
    url: '',
    minutes: 35,
  });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editUrl, setEditUrl] = useState('');

  const resourcesQ = useQuery({
    queryKey: ['resources'],
    queryFn: async () => (await api.get('/resources')).data,
  });
  const subjectsQ = useQuery({
    queryKey: ['subjects'],
    queryFn: async () => (await api.get('/subjects')).data,
  });

  const addMut = useMutation({
    mutationFn: async (payload) => (await api.post('/resources', payload)).data,
    onSuccess: () => {
      setMsg('Learning resource added.');
      setErr('');
      setForm((f) => ({ ...f, topic: '', title: '', url: '' }));
      qc.invalidateQueries({ queryKey: ['resources'] });
    },
    onError: (e) => {
      setMsg('');
      setErr(extractErrorMessage(e));
    },
  });

  const patchMut = useMutation({
    mutationFn: async ({ id, payload }) => (await api.patch(`/resources/${id}`, payload)).data,
    onSuccess: () => {
      setEditingId(null);
      setEditUrl('');
      setMsg('Resource updated.');
      setErr('');
      qc.invalidateQueries({ queryKey: ['resources'] });
    },
    onError: (e) => {
      setMsg('');
      setErr(extractErrorMessage(e));
    },
  });

  if (resourcesQ.isLoading) return <LoadingState label="Loading learning resources..." />;
  if (resourcesQ.isError) return <ErrorState message="Could not load resources." />;

  const subjects = subjectsQ.data?.items || [];
  const activeSubj = form.subjectId || subjects[0]?._id || '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Learning Resources</h1>
        <p className="text-sm text-[var(--ink-muted)]">Add tutorials, exercises, and practice sets matched by difficulty level.</p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <Card opaque className="lg:col-span-4">
          <h2 className="font-display text-lg font-bold">Add Resource</h2>
          {msg && <p className="mt-2 text-xs font-semibold text-emerald-700">{msg}</p>}
          {err && <p className="mt-2 text-xs font-semibold text-rose-600">{err}</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addMut.mutate({ ...form, subjectId: activeSubj, minutes: Number(form.minutes) });
            }}
            className="mt-4 space-y-3"
          >
            <select
              value={activeSubj}
              onChange={(e) => setForm((f) => ({ ...f, subjectId: e.target.value }))}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-sm"
            >
              {subjects.map((s) => <option key={s._id} value={s._id}>{s.code} · {s.name}</option>)}
            </select>
            <input
              required
              placeholder="Title"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Topic"
              value={form.topic}
              onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={form.level}
                onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-sm"
              >
                <option>Beginner</option>
                <option>Intermediate</option>
                <option>Advanced</option>
              </select>
              <input
                type="number"
                min="10"
                max="120"
                value={form.minutes}
                onChange={(e) => setForm((f) => ({ ...f, minutes: e.target.value }))}
                className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <select
              value={form.type}
              onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-sm"
            >
              <option value="tutorial">Tutorial</option>
              <option value="practice">Practice Questions</option>
              <option value="exercise">Exercise</option>
              <option value="revision">Revision</option>
              <option value="video">Video</option>
            </select>
            <input
              type="url"
              placeholder="Resource URL (optional — leave empty to add later)"
              value={form.url}
              onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
            />
            <button type="submit" disabled={addMut.isPending} className="btn-primary flex w-full items-center justify-center gap-1.5 py-2.5 text-sm font-semibold">
              <Plus className="h-4 w-4" /> Save Resource
            </button>
          </form>
        </Card>

        <Card opaque className="lg:col-span-8">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-blue-600" />
            <h2 className="font-display text-lg font-bold">Resource Catalog ({resourcesQ.data?.items?.length || 0})</h2>
          </div>
          <div className="mt-4 space-y-2.5">
            {(resourcesQ.data?.items || []).map((r) => (
              <div key={r._id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--surface-subtle)] p-3.5 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{r.title}</span>
                    {r.reportedBroken && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-800">
                        <Flag className="h-3 w-3" /> Reported Broken
                      </span>
                    )}
                  </div>
                  <div className="text-[var(--ink-muted)]">
                    {r.subjectId?.code} · {r.topic} · {r.level} · {r.minutes} min
                  </div>
                </div>
                {editingId === r._id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="url"
                      value={editUrl}
                      onChange={(e) => setEditUrl(e.target.value)}
                      placeholder="https://..."
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => patchMut.mutate({ id: r._id, payload: { url: editUrl, reportedBroken: false } })}
                      className="btn-primary px-2.5 py-1 text-xs font-semibold"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="text-xs text-[var(--ink-muted)] hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-[#0058BE] hover:underline dark:text-blue-400">
                        Open <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <span className="text-[var(--ink-muted)] italic">No link yet</span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(r._id);
                        setEditUrl(r.url || '');
                      }}
                      className="font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    >
                      {r.url ? 'Edit URL' : 'Add URL'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
