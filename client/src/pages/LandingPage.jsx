import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  GraduationCap,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { useTheme } from '../theme/ThemeContext';
import { PredictionGauge } from '../components/ui/Primitives';

export function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen w-full overflow-x-hidden">
      <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--surface)]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-sm">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <div className="font-display text-sm font-bold">Lumina SPPRS</div>
              <div className="text-[10px] text-[var(--ink-muted)]">Academic Intelligence</div>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-sm font-medium text-[var(--ink-muted)] md:flex">
            <a href="#workflow" className="hover:text-[var(--ink)]">How It Works</a>
            <a href="#roles" className="hover:text-[var(--ink)]">For Every Role</a>
            <a href="#trust" className="hover:text-[var(--ink)]">Privacy & ML</a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)]"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link
              to="/login"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3.5 py-2 text-sm font-semibold hover:bg-[var(--surface-subtle)]"
            >
              Sign In
            </Link>
            <Link to="/register" className="btn-primary hidden px-4 py-2 text-sm font-semibold sm:inline-flex">
              Student Sign Up
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
        {/* Hero */}
        <section className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/80 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
              <ShieldCheck className="h-3.5 w-3.5" /> Explainable ML · WCAG AA · Role-Scoped Privacy
            </span>
            <h1 className="mt-5 font-display text-3xl font-extrabold tracking-tight sm:text-5xl">
              Predict academic outcomes early. Guide every student forward.
            </h1>
            <p className="mt-4 max-w-2xl text-base text-[var(--ink-muted)] sm:text-lg">
              Lumina SPPRS combines continuous assessment data, attendance patterns, and study logs to estimate final exam ranges, surface early support needs, and build personalized weekly learning plans — without ranking students publicly.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/register" className="btn-primary inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold">
                Create Student Account <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-5 py-3 text-sm font-semibold hover:bg-[var(--surface-subtle)]"
              >
                Faculty & Admin Sign In
              </Link>
            </div>
            <div className="mt-8 grid max-w-xl grid-cols-3 gap-3">
              {[
                { label: 'Training records', value: '6,000+' },
                { label: 'Candidate models', value: '4 Models' },
                { label: 'Live score estimate', value: '< 2s' },
              ].map((stat) => (
                <div key={stat.label} className="glass-card p-3.5">
                  <div className="font-display text-lg font-bold tabular-nums sm:text-xl">{stat.value}</div>
                  <div className="text-[11px] text-[var(--ink-muted)]">{stat.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="glass-card p-6 sm:p-8">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Illustrative Estimate Preview
                  </div>
                  <h2 className="mt-1 font-display text-xl font-bold">Semester Forecast</h2>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Good
                </span>
              </div>
              <div className="my-4">
                <PredictionGauge value={78} lower={72} upper={84} size={220} />
              </div>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-2">
                  <span className="font-medium">CS301 · Data Structures</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">86–92 est.</span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-rose-50/70 px-3 py-2 dark:bg-rose-950/40">
                  <span className="font-medium">MATH204 · Linear Algebra</span>
                  <span className="font-semibold text-rose-700 dark:text-rose-300 tabular-nums">Needs Support</span>
                </div>
              </div>
              <p className="mt-4 text-[11px] text-[var(--ink-muted)]">
                Sample illustration only. Real dashboards display live database records and trained model versions.
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="workflow" className="mt-20">
          <h2 className="font-display text-2xl font-bold sm:text-3xl">How SPPRS works</h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            From continuous assessment entry to actionable daily study plans in three transparent steps.
          </p>
          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {[
              {
                icon: ClipboardCheck,
                title: '1. Capture academic signals',
                body: 'Faculty enter internal marks, assignments, and attendance via a validated grid or Appendix B CSV import, while students log daily study hours.',
              },
              {
                icon: Cpu,
                title: '2. Predict score & factors',
                body: 'Our scikit-learn pipeline forecasts each subject’s exam range, assigns a support category, and explains key factors raising or lowering the estimate.',
              },
              {
                icon: BookOpenCheck,
                title: '3. Personalize weekly plan',
                body: 'A transparent rule-based engine schedules beginner, intermediate, or advanced resources within your available daily hours.',
              },
            ].map((step) => {
              const Icon = step.icon;
              return (
                <div key={step.title} className="glass-card p-6">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-blue-600 dark:text-blue-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-bold">{step.title}</h3>
                  <p className="mt-2 text-sm text-[var(--ink-muted)]">{step.body}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Roles */}
        <section id="roles" className="mt-20">
          <h2 className="font-display text-2xl font-bold sm:text-3xl">Built for every academic role</h2>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Server-enforced RBAC ensures each person sees only what they need to take action.
          </p>
          <div className="mt-6 grid gap-5 md:grid-cols-3">
            {[
              {
                icon: GraduationCap,
                title: 'Students',
                body: 'Track marks, attendance, subject predictions, what-if habit simulations, weekly study plans, badges, and downloadable PDF reports.',
                cta: 'Register as Student',
                to: '/register',
              },
              {
                icon: Users,
                title: 'Faculty',
                body: 'Monitor assigned classes, enter marks in a fast validated grid or bulk CSV upload, spot students needing support, and add private notes.',
                cta: 'Sign in to Faculty Portal',
                to: '/login',
              },
              {
                icon: BarChart3,
                title: 'Administrators',
                body: 'Manage users, classes, semesters, subjects, thresholds, immutable audit logs, and compare/activate ML models with 5-fold grouped CV.',
                cta: 'Sign in to Admin Console',
                to: '/login',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.title} className="glass-card flex flex-col justify-between p-6">
                  <div>
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-violet-600 dark:text-violet-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-display text-lg font-bold">{card.title}</h3>
                    <p className="mt-2 text-sm text-[var(--ink-muted)]">{card.body}</p>
                  </div>
                  <Link
                    to={card.to}
                    className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0058BE] hover:underline dark:text-blue-400"
                  >
                    {card.cta} <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              );
            })}
          </div>
        </section>

        {/* Trust Bar */}
        <section id="trust" className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: Lock, title: 'Leakage-Free ML', text: 'Pre-exam features only, student-grouped split, and sensitive attributes excluded.' },
            { icon: CheckCircle2, title: 'Explainable Plans', text: 'Every recommendation states its rule reason, priority, and estimated minutes.' },
            { icon: ClipboardCheck, title: 'Appendix B CSV', text: 'Preview before import with row-level rejection reporting and idempotent upserts.' },
            { icon: ShieldCheck, title: 'Audit & PDF Reports', text: 'Append-only mark change audit history and downloadable PDF progress reports.' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="glass-card p-4">
                <div className="flex items-center gap-2 font-display text-sm font-semibold">
                  <Icon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  {item.title}
                </div>
                <p className="mt-1.5 text-xs text-[var(--ink-muted)]">{item.text}</p>
              </div>
            );
          })}
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)] py-6 text-center text-xs text-[var(--ink-muted)]">
        Lumina SPPRS · Predictions are statistical estimates to support learning, never sole academic penalties · WCAG 2.1 AA
      </footer>
    </div>
  );
}
