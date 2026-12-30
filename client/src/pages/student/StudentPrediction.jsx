import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PredictionGauge,
  StatusBadge,
  SyntheticNotice,
} from '../../components/ui/Primitives';

export function StudentPrediction() {
  const qc = useQueryClient();
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [simHours, setSimHours] = useState(2);
  const [simAttendance, setSimAttendance] = useState(75);
  const [simResult, setSimResult] = useState(null);
  const [runMsg, setRunMsg] = useState('');

  const predQ = useQuery({
    queryKey: ['predictions'],
    queryFn: async () => (await api.get('/predictions')).data,
  });

  const latestList = predQ.data?.latest || [];
  const historyList = predQ.data?.history || [];
  const activePred =
    latestList.find((p) => p.subjectId?._id === selectedSubjectId) || latestList[0] || null;

  useEffect(() => {
    if (activePred) {
      setSelectedSubjectId(activePred.subjectId?._id);
      setSimHours(Number(activePred.inputs?.study_hours_per_day ?? 2));
      setSimAttendance(Number(activePred.inputs?.attendance_percentage ?? 75));
      setSimResult(null);
    }
  }, [activePred?._id]);

  const runMut = useMutation({
    mutationFn: async (subjectId) =>
      (await api.post('/predictions/run', subjectId ? { subjectId } : {})).data,
    onSuccess: (data) => {
      if (data?.result?.status === 'missing_inputs') {
        setRunMsg(`Missing required inputs: ${data.result.missing.join(', ')}.`);
      } else if (data?.results) {
        const missing = data.results.filter((r) => r.status === 'missing_inputs');
        if (missing.length > 0) {
          setRunMsg(
            `Ran predictions. Some subjects are missing required inputs: ${missing
              .map((m) => `${m.subjectCode || 'Subject'} (${m.missing.join(', ')})`)
              .join('; ')}.`
          );
        } else {
          setRunMsg('Predictions refreshed for all enrolled subjects.');
        }
      } else if (data?.result?.fallback) {
        setRunMsg('ML service is currently offline — showing your last saved estimate with its date.');
      } else {
        setRunMsg('Prediction refreshed successfully.');
      }
      qc.invalidateQueries({ queryKey: ['predictions'] });
    },
    onError: (err) => setRunMsg(extractErrorMessage(err)),
  });

  const simMut = useMutation({
    mutationFn: async () =>
      (
        await api.post('/predictions/what-if', {
          subjectId: activePred?.subjectId?._id,
          study_hours_per_day: Number(simHours),
          attendance_percentage: Number(simAttendance),
        })
      ).data,
    onSuccess: (data) => setSimResult(data),
    onError: () => setSimResult(null),
  });

  if (predQ.isLoading) return <LoadingState label="Loading predictions..." />;
  if (predQ.isError) return <ErrorState message="Could not load predictions." onRetry={() => predQ.refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Performance Prediction & What-If Simulator</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Inspect key factors affecting your estimate and try study/attendance scenarios without saving.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {latestList.length > 0 && (
            <select
              value={activePred?.subjectId?._id || ''}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3.5 py-2 text-sm font-medium"
              aria-label="Select subject"
            >
              {latestList.map((p) => (
                <option key={p._id} value={p.subjectId?._id}>
                  {p.subjectId?.code} · {p.subjectId?.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={runMut.isPending}
            onClick={() => runMut.mutate(activePred?.subjectId?._id || null)}
            className="btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold"
          >
            <RefreshCw className={`h-4 w-4 ${runMut.isPending ? 'animate-spin' : ''}`} /> Run Prediction
          </button>
        </div>
      </div>

      <SyntheticNotice dataSource={activePred?.dataSource || 'synthetic'} />

      {predQ.data?.mlHealth && !predQ.data.mlHealth.online && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          ML prediction service is currently offline — displaying last saved predictions with their timestamps.
        </div>
      )}

      {runMsg && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200">
          {runMsg}
        </div>
      )}

      {!activePred ? (
        <EmptyState
          icon={SlidersHorizontal}
          title="No prediction available yet"
          description="Required inputs (previous marks, internal, assignment, attendance, and study hours) must be present before running a prediction."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold">
                  {activePred.subjectId?.code} · {activePred.subjectId?.name}
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Estimate · Model {activePred.modelVersion} · Saved{' '}
                  {new Date(activePred.predictedAt).toLocaleDateString()}
                </p>
              </div>
              <StatusBadge status={activePred.category} />
            </div>

            <div className="my-5">
              <PredictionGauge value={activePred.predicted} lower={activePred.lower} upper={activePred.upper} />
            </div>

            <h3 className="font-display text-sm font-bold">Key Contributing Factors</h3>
            <div className="mt-2.5 space-y-2">
              {(activePred.factorDetails || []).length > 0
                ? activePred.factorDetails.map((f, i) => (
                    <div
                      key={i}
                      className={`flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-semibold ${
                        f.direction === 'positive'
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300'
                      }`}
                    >
                      <span>{f.label}</span>
                      <span className="tabular-nums">
                        {f.impact >= 0 ? `+${f.impact}` : f.impact} pts
                      </span>
                    </div>
                  ))
                : (activePred.factors || []).map((txt, i) => (
                    <div key={i} className="rounded-xl bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium">
                      {txt}
                    </div>
                  ))}
            </div>
          </Card>

          <Card className="lg:col-span-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold">What-If Simulator</h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Adjust habits to explore how changes might affect your estimate.
                </p>
              </div>
              <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-semibold">
                Not Saved
              </span>
            </div>

            <div className="mt-6 space-y-6">
              <div>
                <div className="mb-1.5 flex justify-between text-sm">
                  <label htmlFor="sim-hours" className="font-semibold">Daily Study Hours</label>
                  <span className="font-bold text-[#0058BE] dark:text-blue-400 tabular-nums">
                    {Number(simHours).toFixed(1)} hrs/day
                  </span>
                </div>
                <input
                  id="sim-hours"
                  type="range"
                  min="0"
                  max="12"
                  step="0.5"
                  value={simHours}
                  onChange={(e) => setSimHours(Number(e.target.value))}
                  className="w-full accent-[#0058BE]"
                />
              </div>

              <div>
                <div className="mb-1.5 flex justify-between text-sm">
                  <label htmlFor="sim-att" className="font-semibold">Target Attendance %</label>
                  <span className="font-bold text-[#0058BE] dark:text-blue-400 tabular-nums">
                    {simAttendance}%
                  </span>
                </div>
                <input
                  id="sim-att"
                  type="range"
                  min="30"
                  max="100"
                  step="1"
                  value={simAttendance}
                  onChange={(e) => setSimAttendance(Number(e.target.value))}
                  className="w-full accent-[#06B6D4]"
                />
              </div>

              <button
                type="button"
                onClick={() => simMut.mutate()}
                disabled={simMut.isPending}
                className="btn-primary w-full py-2.5 text-sm font-semibold"
              >
                {simMut.isPending ? 'Simulating...' : 'Run What-If Estimate'}
              </button>

              <div className="rounded-2xl bg-[var(--surface-subtle)] p-4">
                <div className="text-xs font-medium text-[var(--ink-muted)]">Simulated Estimate</div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <div className="font-display text-3xl font-bold tabular-nums">
                    {simResult ? simResult.predicted : activePred.predicted}
                    <span className="ml-2 text-sm font-medium text-[var(--ink-muted)]">
                      ({simResult ? `${simResult.lower}–${simResult.upper}` : `${activePred.lower}–${activePred.upper}`})
                    </span>
                  </div>
                  <StatusBadge status={simResult?.category || activePred.category} />
                </div>
                {simResult && (
                  <p className="mt-2 text-xs text-[var(--ink-muted)] tabular-nums">
                    Delta vs. current saved estimate:{' '}
                    <strong>
                      {simResult.predicted - activePred.predicted >= 0 ? '+' : ''}
                      {(simResult.predicted - activePred.predicted).toFixed(1)} marks
                    </strong>
                  </p>
                )}
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Prediction History (FR-PRE-07) */}
      <Card opaque>
        <h2 className="font-display text-lg font-bold">Prediction History</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                <th className="py-2 pr-3 font-semibold">Date</th>
                <th className="py-2 pr-3 font-semibold">Subject</th>
                <th className="py-2 pr-3 text-right font-semibold">Estimate</th>
                <th className="py-2 pr-3 font-semibold">Category</th>
                <th className="py-2 font-semibold">Model</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
              {historyList.slice(0, 12).map((h) => (
                <tr key={h._id}>
                  <td className="py-2.5 pr-3 text-xs text-[var(--ink-muted)]">
                    {new Date(h.predictedAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 pr-3 font-medium">{h.subjectId?.code}</td>
                  <td className="py-2.5 pr-3 text-right font-semibold">
                    {h.predicted} ({h.lower}–{h.upper})
                  </td>
                  <td className="py-2.5 pr-3"><StatusBadge status={h.category} /></td>
                  <td className="py-2.5 text-xs text-[var(--ink-muted)]">{h.modelVersion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
