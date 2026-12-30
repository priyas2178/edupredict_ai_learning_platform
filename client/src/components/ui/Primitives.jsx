import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  TrendingUp,
} from 'lucide-react';
import { clsx } from 'clsx';

export function cn(...inputs) {
  return clsx(inputs);
}

const STATUS_STYLES = {
  Excellent: {
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: Award,
    label: 'Excellent',
  },
  Strong: {
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: Award,
    label: 'Strong',
  },
  Good: {
    cls: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    icon: TrendingUp,
    label: 'Good',
  },
  Average: {
    cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    icon: Clock,
    label: 'Average',
  },
  Developing: {
    cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    icon: Clock,
    label: 'Developing',
  },
  'At Risk': {
    cls: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    icon: AlertCircle,
    label: 'Needs Support (At Risk)',
  },
  Weak: {
    cls: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    icon: AlertCircle,
    label: 'Needs Support',
  },
  High: {
    cls: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    icon: AlertTriangle,
    label: 'High Priority',
  },
  Medium: {
    cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    icon: Info,
    label: 'Medium',
  },
  Low: {
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: CheckCircle2,
    label: 'Low',
  },
  Active: {
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: CheckCircle2,
    label: 'Active',
  },
  Completed: {
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: CheckCircle2,
    label: 'Completed',
  },
  Pending: {
    cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    icon: Clock,
    label: 'Pending',
  },
  candidate: {
    cls: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
    icon: Info,
    label: 'Candidate',
  },
  active: {
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    icon: CheckCircle2,
    label: 'Active',
  },
  retired: {
    cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    icon: Clock,
    label: 'Retired',
  },
};

export function StatusBadge({ status, text, className = '' }) {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.Pending;
  const Icon = cfg.icon;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        cfg.cls,
        className
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{text || cfg.label}</span>
    </span>
  );
}

export function Card({ children, className = '', opaque = false }) {
  return <div className={cn(opaque ? 'opaque-card' : 'glass-card', 'p-5', className)}>{children}</div>;
}

export function LoadingState({ label = 'Loading data...' }) {
  return (
    <div className="glass-card flex min-h-[180px] flex-col items-center justify-center gap-3 p-8 text-center" role="status">
      <Loader2 className="h-6 w-6 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
      <p className="text-sm text-[var(--ink-muted)]">{label}</p>
    </div>
  );
}

export function EmptyState({ icon: Icon = Info, title, description, action }) {
  return (
    <div className="glass-card flex min-h-[190px] flex-col items-center justify-center gap-2 p-8 text-center">
      <div className="mb-1 flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-blue-600 dark:text-blue-400">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="font-display text-base font-semibold">{title}</h3>
      {description && <p className="max-w-md text-sm text-[var(--ink-muted)]">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function ErrorState({ message = 'Could not load this view.', onRetry }) {
  return (
    <div
      className="opaque-card flex flex-col items-center justify-center gap-2 border-rose-200 bg-rose-50/60 p-6 text-center dark:border-rose-900 dark:bg-rose-950/30"
      role="alert"
    >
      <AlertCircle className="h-6 w-6 text-rose-600 dark:text-rose-400" aria-hidden="true" />
      <p className="text-sm font-medium text-rose-800 dark:text-rose-200">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 rounded-xl border border-rose-300 bg-white px-4 py-1.5 text-sm font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function SyntheticNotice({ dataSource = 'synthetic', compact = false }) {
  if (dataSource !== 'synthetic') return null;
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-xl border border-blue-200/80 bg-blue-50/75 text-blue-900 dark:border-blue-800/70 dark:bg-blue-950/45 dark:text-blue-200',
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-2 text-xs'
      )}
    >
      <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        Estimates are statistical guidance trained on <strong>synthetic development data</strong> — not the sole basis for academic decisions.
      </span>
    </div>
  );
}

export function ConfirmModal({ open, title, message, confirmLabel = 'Confirm', danger = false, onConfirm, onCancel, loading = false }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
    >
      <div className="opaque-card w-full max-w-md p-6">
        <h3 id="confirm-title" className="font-display text-lg font-bold">
          {title}
        </h3>
        <p className="mt-2 text-sm text-[var(--ink-muted)]">{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold hover:bg-[var(--surface-subtle)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={cn(
              'rounded-xl px-4 py-2 text-sm font-semibold text-white',
              danger ? 'bg-rose-600 hover:bg-rose-700' : 'btn-primary'
            )}
          >
            {loading ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PredictionGauge({ value = 0, lower, upper, size = 188, label = 'Likely range' }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  const stroke = 16;
  const radius = (size - stroke) / 2;
  const circumference = Math.PI * radius; // Semi-circle
  const dashOffset = circumference * (1 - pct / 100);
  const strokeColor =
    pct >= 85 ? '#10B981' : pct >= 70 ? '#2170E4' : pct >= 50 ? '#F59E0B' : '#EF4444';

  return (
    <div className="flex flex-col items-center">
      <svg
        width={size}
        height={size * 0.62}
        viewBox={`0 0 ${size} ${size * 0.62}`}
        role="img"
        aria-label={`Predicted marks ${pct} out of 100`}
      >
        <defs>
          <linearGradient id="spprsGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={strokeColor} />
            <stop offset="100%" stopColor={pct >= 70 ? '#06B6D4' : strokeColor} />
          </linearGradient>
        </defs>
        <path
          d={`M ${stroke / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - stroke / 2} ${size / 2}`}
          fill="none"
          stroke="currentColor"
          className="text-slate-200 dark:text-slate-700/80"
          strokeWidth={stroke}
          strokeLinecap="round"
        />
        <path
          d={`M ${stroke / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - stroke / 2} ${size / 2}`}
          fill="none"
          stroke="url(#spprsGaugeGrad)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 450ms ease-out' }}
        />
        <text
          x={size / 2}
          y={size * 0.44}
          textAnchor="middle"
          className="fill-[var(--ink)] font-display tabular-nums"
          fontSize="40"
          fontWeight="700"
        >
          {Math.round(pct)}
        </text>
        {lower !== undefined && upper !== undefined && (
          <text
            x={size / 2}
            y={size * 0.56}
            textAnchor="middle"
            className="fill-[var(--ink-muted)] tabular-nums"
            fontSize="11.5"
            fontWeight="500"
          >
            {label}: {Math.round(lower)}–{Math.round(upper)} marks
          </text>
        )}
      </svg>
    </div>
  );
}
