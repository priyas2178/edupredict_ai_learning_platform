import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Moon, ShieldCheck, Sparkles, Sun } from 'lucide-react';
import { useAuth, homePathForRole } from '../hooks/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { api, extractErrorMessage, extractFieldErrors } from '../services/api';
import { cn } from '../components/ui/Primitives';
import { DEPARTMENTS, YEARS, formatDepartmentLabel } from '../data/departments';

export function AuthPage({ initialMode = 'login' }) {
  const { login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [mode, setMode] = useState(params.get('mode') || initialMode);
  const [showPw, setShowPw] = useState(false);
  const [departments, setDepartments] = useState(DEPARTMENTS);
  const [classes, setClasses] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [notice, setNotice] = useState('');
  const [devResetToken, setDevResetToken] = useState('');

  const [form, setForm] = useState({
    name: '',
    email: '',
    registerNo: '',
    department: DEPARTMENTS[0].code,
    year: YEARS[0],
    classId: '',
    password: '',
    token: params.get('token') || '',
    newPassword: '',
  });

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    api
      .get('/public/classes')
      .then((res) => {
        const list = res.data.classes || [];
        const apiDepts = res.data.departments || [];
        setClasses(list);
        if (apiDepts.length > 0) {
          const merged = new Map(DEPARTMENTS.map((d) => [d.code.toUpperCase(), d]));
          for (const d of apiDepts) {
            const code = String(d.code || '').toUpperCase();
            if (code && !merged.has(code)) {
              merged.set(code, {
                code,
                name: d.name,
                label: formatDepartmentLabel(code, d.name),
              });
            }
          }
          setDepartments([...merged.values()]);
        }
      })
      .catch(() => {});
  }, []);

  const selectedDeptObj = departments.find((d) => d.code === form.department) || departments[0];
  const classOptions = YEARS.map((yr) => {
    const match = classes.find(
      (c) =>
        String(c.department || '').toUpperCase() === String(form.department || '').toUpperCase() &&
        c.name === yr
    );
    return { value: yr, label: yr, classId: match?._id || '' };
  });

  const handleDepartmentChange = (deptCode) => {
    setForm((prev) => ({
      ...prev,
      department: deptCode,
      year: YEARS[0],
      classId: '',
    }));
    if (fieldErrors.department || fieldErrors.year || fieldErrors.classId) {
      setFieldErrors((prev) => ({ ...prev, department: '', year: '', classId: '' }));
    }
  };

  const updateField = (k, v) => {
    setForm((prev) => ({ ...prev, [k]: v }));
    if (fieldErrors[k]) setFieldErrors((prev) => ({ ...prev, [k]: '' }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setNotice('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const u = await login(form.email, form.password);
        navigate(homePathForRole(u.role));
      } else if (mode === 'register') {
        const matched = classOptions.find((opt) => opt.value === form.year);
        const payload = {
          name: form.name,
          email: form.email,
          registerNo: form.registerNo,
          department: form.department,
          year: form.year,
          password: form.password,
        };
        if (matched?.classId) payload.classId = matched.classId;
        const u = await register(payload);
        setNotice('Student account created successfully! Redirecting to your dashboard...');
        setTimeout(() => navigate(homePathForRole(u.role)), 600);
      } else if (mode === 'forgot') {
        const { data } = await api.post('/auth/forgot-password', { email: form.email });
        setNotice(data.message);
        if (data.devResetToken) {
          setDevResetToken(data.devResetToken);
          setForm((prev) => ({ ...prev, token: data.devResetToken }));
        }
      } else if (mode === 'reset') {
        const { data } = await api.post('/auth/reset-password', {
          token: form.token,
          newPassword: form.newPassword,
        });
        setNotice(data.message);
        setMode('login');
      }
    } catch (err) {
      setError(extractErrorMessage(err));
      setFieldErrors(extractFieldErrors(err));
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (email, password) => {
    setMode('login');
    setForm((prev) => ({ ...prev, email, password }));
    setError('');
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden px-4 py-6 sm:px-6">
      <div className="mx-auto flex max-w-6xl items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white">
            <Sparkles className="h-5 w-5" />
          </span>
          <div className="leading-tight">
            <div className="font-display text-sm font-bold">Lumina SPPRS</div>
            <div className="text-[10px] text-[var(--ink-muted)]">AI Academic Intelligence</div>
          </div>
        </Link>
        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)]"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <div className="mx-auto mt-10 grid max-w-6xl items-center gap-10 lg:grid-cols-12">
        <div className="hidden lg:col-span-6 lg:block">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/80 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
            <Lock className="h-3.5 w-3.5" /> JWT + httpOnly Refresh · Role-Scoped Access
          </span>
          <h1 className="mt-5 font-display text-4xl font-extrabold leading-tight">
            Secure access for students, faculty, and administrators.
          </h1>
          <p className="mt-4 max-w-lg text-base text-[var(--ink-muted)]">
            Students can self-register using their institutional register number. Faculty and administrator accounts are provisioned by your institution.
          </p>
          <div className="glass-card mt-6 max-w-lg p-5">
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" /> Privacy & Fair Estimates
            </div>
            <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
              Predictions use only pre-exam academic signals and study logs — never demographic attributes — and are never used as a sole academic penalty.
            </p>
          </div>
          <div className="mt-6 max-w-lg space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              Quick Demo Credentials (Seeded Dev DB)
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fillDemo('aanya.sharma@spprs.edu', 'Student@123')}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
              >
                Student (Aanya)
              </button>
              <button
                type="button"
                onClick={() => fillDemo('faculty@spprs.edu', 'Faculty@123')}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
              >
                Faculty (Dr. Menon)
              </button>
              <button
                type="button"
                onClick={() => fillDemo('admin@spprs.edu', 'Admin@123')}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-subtle)]"
              >
                Admin (Dr. Rao)
              </button>
            </div>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md lg:col-span-6">
          <div className="opaque-card p-6 sm:p-8">
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--surface-subtle)] p-1 text-xs font-semibold">
              {[
                { key: 'login', label: 'Sign In' },
                { key: 'register', label: 'Register' },
                { key: 'forgot', label: 'Forgot' },
                { key: 'reset', label: 'Reset' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setMode(tab.key);
                    setError('');
                    setFieldErrors({});
                    setNotice('');
                  }}
                  className={cn(
                    'rounded-lg py-2 transition-colors',
                    mode === tab.key
                      ? 'bg-[#0058BE] text-white shadow-sm'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <h2 className="mt-6 font-display text-2xl font-bold">
              {mode === 'login' && 'Sign in to your account'}
              {mode === 'register' && 'Create student account'}
              {mode === 'forgot' && 'Reset your password'}
              {mode === 'reset' && 'Set a new password'}
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              {mode === 'login' && 'You will be routed directly to your role dashboard.'}
              {mode === 'register' && 'Accounts created here always receive the Student role.'}
              {mode === 'forgot' && 'Enter your account email to request a 30-minute single-use link.'}
              {mode === 'reset' && 'Paste your reset token and choose a strong password.'}
            </p>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
                {error}
              </div>
            )}
            {notice && (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
                <p>{notice}</p>
                {devResetToken && (
                  <button
                    type="button"
                    onClick={() => setMode('reset')}
                    className="mt-2 font-semibold underline"
                  >
                    Use dev reset token to set new password →
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'register' && (
                <>
                  <div>
                    <label htmlFor="auth-name" className="mb-1 block text-xs font-semibold">Full Name</label>
                    <input
                      id="auth-name"
                      required
                      value={form.name}
                      onChange={(e) => updateField('name', e.target.value)}
                      placeholder="Aanya Sharma"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 text-sm"
                    />
                    {fieldErrors.name && <p className="mt-1 text-xs text-rose-600">{fieldErrors.name}</p>}
                  </div>
                  <div>
                    <label htmlFor="auth-dept" className="mb-1 block text-xs font-semibold">Department</label>
                    <select
                      id="auth-dept"
                      required
                      value={form.department}
                      onChange={(e) => handleDepartmentChange(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2.5 text-sm"
                    >
                      {departments.map((d) => (
                        <option key={d.code} value={d.code}>{d.label}</option>
                      ))}
                    </select>
                    {fieldErrors.department && <p className="mt-1 text-xs text-rose-600">{fieldErrors.department}</p>}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="auth-reg" className="mb-1 block text-xs font-semibold">Register Number</label>
                      <input
                        id="auth-reg"
                        required
                        value={form.registerNo}
                        onChange={(e) => updateField('registerNo', e.target.value)}
                        placeholder="REG2024CS099"
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 text-sm uppercase"
                      />
                      {fieldErrors.registerNo && <p className="mt-1 text-xs text-rose-600">{fieldErrors.registerNo}</p>}
                    </div>
                    <div>
                      <label htmlFor="auth-class" className="mb-1 block text-xs font-semibold">Class / Year</label>
                      <select
                        id="auth-class"
                        required
                        value={form.year}
                        onChange={(e) => updateField('year', e.target.value)}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2.5 text-sm"
                      >
                        {classOptions.map((opt) => (
                          <option key={`${selectedDeptObj?.code}-${opt.value}`} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      {(fieldErrors.year || fieldErrors.classId) && (
                        <p className="mt-1 text-xs text-rose-600">{fieldErrors.year || fieldErrors.classId}</p>
                      )}
                    </div>
                  </div>
                </>
              )}

              {(mode === 'login' || mode === 'register' || mode === 'forgot') && (
                <div>
                  <label htmlFor="auth-email" className="mb-1 block text-xs font-semibold">Institutional Email</label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder="name@spprs.edu"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 text-sm"
                  />
                  {fieldErrors.email && <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>}
                </div>
              )}

              {(mode === 'login' || mode === 'register') && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label htmlFor="auth-pw" className="text-xs font-semibold">Password</label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => setMode('forgot')}
                        className="text-xs font-semibold text-[#0058BE] hover:underline dark:text-blue-400"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-pw"
                      type={showPw ? 'text' : 'password'}
                      required
                      value={form.password}
                      onChange={(e) => updateField('password', e.target.value)}
                      placeholder="At least 8 characters with letter & number"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 pr-10 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((s) => !s)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--ink-muted)]"
                      aria-label={showPw ? 'Hide password' : 'Show password'}
                    >
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {fieldErrors.password && <p className="mt-1 text-xs text-rose-600">{fieldErrors.password}</p>}
                </div>
              )}

              {mode === 'reset' && (
                <>
                  <div>
                    <label htmlFor="reset-token" className="mb-1 block text-xs font-semibold">Reset Token</label>
                    <input
                      id="reset-token"
                      required
                      value={form.token}
                      onChange={(e) => updateField('token', e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="reset-newpw" className="mb-1 block text-xs font-semibold">New Password</label>
                    <input
                      id="reset-newpw"
                      type="password"
                      required
                      value={form.newPassword}
                      onChange={(e) => updateField('newPassword', e.target.value)}
                      placeholder="Min 8 chars, include letter & number"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3.5 py-2.5 text-sm"
                    />
                    {fieldErrors.newPassword && <p className="mt-1 text-xs text-rose-600">{fieldErrors.newPassword}</p>}
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary flex w-full items-center justify-center gap-2 py-3 text-sm font-semibold"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                  ? 'Create Student Account'
                  : mode === 'forgot'
                  ? 'Send Reset Link'
                  : 'Update Password'}
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <p className="mt-4 text-center text-[11px] text-[var(--ink-muted)]">
              Rate-limited for security · 15-min access token & 7-day httpOnly refresh session
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
