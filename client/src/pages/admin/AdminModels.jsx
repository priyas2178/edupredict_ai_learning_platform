import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
import { RefreshCw, Upload } from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import {
  Card,
  ConfirmModal,
  ErrorState,
  LoadingState,
  StatusBadge,
  SyntheticNotice,
} from '../../components/ui/Primitives';

export function AdminModels() {
  const qc = useQueryClient();
  const [seed, setSeed] = useState(42);
  const [dataSource, setDataSource] = useState('synthetic');
  const [file, setFile] = useState(null);
  const [activateTarget, setActivateTarget] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const modelsQ = useQuery({
    queryKey: ['models'],
    queryFn: async () => (await api.get('/models')).data,
  });

  const trainMut = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      fd.append('seed', String(seed));
      fd.append('dataSource', dataSource);
      fd.append('activate', 'false'); // ML-11: Require explicit confirmation before activation!
      if (file) fd.append('file', file);
      return (await api.post('/models', fd)).data;
    },
    onSuccess: (d) => {
      setMsg(`Trained candidate ${d.model?.version} (${d.model?.algorithm}). Review metrics below before activating.`);
      setErr('');
      qc.invalidateQueries({ queryKey: ['models'] });
    },
    onError: (e) => {
      setMsg('');
      setErr(extractErrorMessage(e));
    },
  });

  const activateMut = useMutation({
    mutationFn: async (version) => (await api.post(`/models/${encodeURIComponent(version)}/activate`)).data,
    onSuccess: (d) => {
      setMsg(`Model ${d.active_version} is now active.`);
      setErr('');
      setActivateTarget(null);
      qc.invalidateQueries({ queryKey: ['models'] });
    },
    onError: (e) => {
      setActivateTarget(null);
      setErr(extractErrorMessage(e));
    },
  });

  if (modelsQ.isLoading) return <LoadingState label="Loading ML model registry..." />;
  if (modelsQ.isError) {
    return (
      <ErrorState
        message="ML prediction service is currently offline. Start the Python FastAPI service on port 8000 to inspect or retrain models."
        onRetry={() => modelsQ.refetch()}
      />
    );
  }

  const models = modelsQ.data?.models || [];
  const activeVersion = modelsQ.data?.active_version;
  const activeModel = models.find((m) => m.version === activeVersion) || models[models.length - 1];
  const cvResults = activeModel?.cv_results || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">ML Model Comparison & Retraining</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Compares Mean Baseline, Linear Regression, Decision Tree, and Random Forest using 5-fold grouped CV (ML-04 to ML-12).
          </p>
        </div>
      </div>

      <SyntheticNotice dataSource={activeModel?.data_source || 'synthetic'} />

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
          {err}
        </div>
      )}

      {activeModel && (
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <StatusBadge status="active" text="Active Model" />
              <span className="text-xs text-[var(--ink-muted)]">
                Trained {new Date(activeModel.trained_at).toLocaleDateString()} · {activeModel.n_rows?.toLocaleString()} rows ({activeModel.n_students} students) · Seed {activeModel.seed}
              </span>
            </div>
            <h2 className="mt-2 font-display text-xl font-bold">
              {activeModel.algorithm} ({activeModel.version})
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">{activeModel.disclaimer}</p>
          </div>
          <div className="flex gap-5 tabular-nums">
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)]">MAE</div>
              <div className="font-display text-2xl font-bold">{activeModel.test_metrics?.mae}</div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)]">RMSE</div>
              <div className="font-display text-2xl font-bold">{activeModel.test_metrics?.rmse}</div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)]">R²</div>
              <div className="font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {activeModel.test_metrics?.r2}
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold text-[var(--ink-muted)]">At-Risk Recall</div>
              <div className="font-display text-2xl font-bold text-blue-600 dark:text-blue-400">
                {activeModel.test_metrics?.at_risk_recall}
              </div>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <Card opaque className="lg:col-span-7">
          <h2 className="font-display text-lg font-bold">4-Model 5-Fold Grouped CV Comparison ({activeModel?.version})</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[500px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                  <th className="py-2 pr-3 font-semibold">Candidate Algorithm</th>
                  <th className="py-2 px-2 text-right font-semibold">CV MAE</th>
                  <th className="py-2 px-2 text-right font-semibold">CV RMSE</th>
                  <th className="py-2 px-2 text-right font-semibold">CV R²</th>
                  <th className="py-2 pl-2 text-right font-semibold">At-Risk Recall</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
                {cvResults.map((c) => (
                  <tr key={c.key}>
                    <td className="py-2.5 pr-3 font-semibold">{c.name}</td>
                    <td className="py-2.5 px-2 text-right">{c.cv_mae}</td>
                    <td className="py-2.5 px-2 text-right font-semibold">{c.cv_rmse}</td>
                    <td className="py-2.5 px-2 text-right">{c.cv_r2}</td>
                    <td className="py-2.5 pl-2 text-right">{c.cv_at_risk_recall}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cvResults} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="cv_mae" name="MAE" fill="#2170E4" radius={[6, 6, 0, 0]} />
                <Bar dataKey="cv_rmse" name="RMSE" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card opaque className="lg:col-span-5">
          <h2 className="font-display text-lg font-bold">Train Candidate Model</h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Candidates are saved without replacing the active model until you confirm activation (ML-11).
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              trainMut.mutate();
            }}
            className="mt-4 space-y-3.5"
          >
            <div>
              <label className="mb-1 block text-xs font-semibold">Random Seed (ML-12 reproducible)</label>
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Data Source Label</label>
              <select
                value={dataSource}
                onChange={(e) => setDataSource(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-sm"
              >
                <option value="synthetic">Synthetic development data</option>
                <option value="institutional">De-identified institutional CSV</option>
              </select>
            </div>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-4 text-xs font-semibold">
              <Upload className="h-4 w-4" />
              {file ? file.name : 'Optional: Upload training CSV (defaults to 6,000 synthetic rows)'}
              <input type="file" accept=".csv" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
            <button
              type="submit"
              disabled={trainMut.isPending}
              className="btn-primary flex w-full items-center justify-center gap-2 py-2.5 text-sm font-semibold"
            >
              <RefreshCw className={`h-4 w-4 ${trainMut.isPending ? 'animate-spin' : ''}`} />
              {trainMut.isPending ? 'Training 4 candidate models...' : 'Retrain Candidate Model'}
            </button>
          </form>
        </Card>
      </div>

      <Card opaque>
        <h2 className="font-display text-lg font-bold">Version Registry</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                <th className="py-2 pr-3">Version</th>
                <th className="py-2 pr-3">Winner Algorithm</th>
                <th className="py-2 px-2">Source</th>
                <th className="py-2 px-2 text-right">Test RMSE</th>
                <th className="py-2 px-2 text-right">Test R²</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
              {models.map((m) => (
                <tr key={m.version}>
                  <td className="py-2.5 pr-3 font-mono font-bold">{m.version}</td>
                  <td className="py-2.5 pr-3">{m.algorithm}</td>
                  <td className="py-2.5 px-2 text-xs capitalize">{m.data_source}</td>
                  <td className="py-2.5 px-2 text-right">{m.test_metrics?.rmse}</td>
                  <td className="py-2.5 px-2 text-right">{m.test_metrics?.r2}</td>
                  <td className="py-2.5 px-3"><StatusBadge status={m.status} /></td>
                  <td className="py-2.5 text-right">
                    {m.version === activeVersion ? (
                      <span className="text-xs text-[var(--ink-muted)]">Currently Active</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActivateTarget(m)}
                        className="rounded-xl border border-[var(--border-subtle)] px-3 py-1 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
                      >
                        Activate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <ConfirmModal
        open={Boolean(activateTarget)}
        title={`Activate Model ${activateTarget?.version}?`}
        message={`This will replace ${activeVersion} with ${activateTarget?.version} (${activateTarget?.algorithm}, Test RMSE ${activateTarget?.test_metrics?.rmse}) for all future predictions.`}
        confirmLabel="Confirm Activation"
        loading={activateMut.isPending}
        onCancel={() => setActivateTarget(null)}
        onConfirm={() => activateMut.mutate(activateTarget.version)}
      />
    </div>
  );
}
