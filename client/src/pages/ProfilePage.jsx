import React, { useState } from 'react';
import { Camera, KeyRound, Save } from 'lucide-react';
import { useAuth } from '../hooks/AuthContext';
import { api, extractErrorMessage, extractFieldErrors } from '../services/api';
import { Card } from '../components/ui/Primitives';

const DAYS = [
  ['mon', 'Monday'],
  ['tue', 'Tuesday'],
  ['wed', 'Wednesday'],
  ['thu', 'Thursday'],
  ['fri', 'Friday'],
  ['sat', 'Saturday'],
  ['sun', 'Sunday'],
];

export function ProfilePage() {
  const { user, refreshMe } = useAuth();
  const isStudent = user?.role === 'student';

  const [form, setForm] = useState({
    name: user?.name || '',
    phone: user?.profile?.phone || '',
    address: user?.profile?.address || '',
    studyGoal: user?.profile?.studyGoal || '',
    availability: user?.profile?.availability || { mon: 2, tue: 2, wed: 2, thu: 2, fri: 2, sat: 3, sun: 2 },
  });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwErrs, setPwErrs] = useState({});

  const saveProfile = async (e) => {
    e.preventDefault();
    setMsg('');
    setErrMsg('');
    try {
      const payload = isStudent
        ? {
            name: form.name,
            phone: form.phone,
            address: form.address,
            studyGoal: form.studyGoal,
            availability: Object.fromEntries(
              DAYS.map(([k]) => [k, Number(form.availability[k] ?? 0)])
            ),
          }
        : { name: form.name };
      await api.patch('/users/me', payload);
      await refreshMe();
      setMsg('Profile and study availability saved.');
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    }
  };

  const handlePhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg('');
    setErrMsg('');
    const fd = new FormData();
    fd.append('photo', file);
    try {
      await api.post('/users/me/photo', fd);
      await refreshMe();
      setMsg('Profile photo updated.');
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwMsg('');
    setPwErrs({});
    try {
      const { data } = await api.post('/users/me/change-password', pwForm);
      setPwMsg(data.message);
      setPwForm({ currentPassword: '', newPassword: '' });
    } catch (err) {
      setErrMsg(extractErrorMessage(err));
      setPwErrs(extractFieldErrors(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Profile & Settings</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          {isStudent
            ? 'Email, register number, and class can only be updated by an administrator.'
            : 'Manage your account details and password.'}
        </p>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
          {errMsg}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <Card opaque className="lg:col-span-7">
          <h2 className="font-display text-lg font-bold">Account Details</h2>

          {isStudent && (
            <div className="mt-4 flex flex-wrap items-center gap-4">
              {user?.profile?.photoUrl ? (
                <img
                  src={user.profile.photoUrl}
                  alt={user.name}
                  className="h-16 w-16 rounded-2xl object-cover border border-[var(--border-subtle)]"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] font-display text-xl font-bold text-blue-600">
                  {user?.name?.slice(0, 2).toUpperCase()}
                </div>
              )}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-subtle)]">
                <Camera className="h-4 w-4" /> Upload JPG/PNG (max 2 MB)
                <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={handlePhoto} />
              </label>
            </div>
          )}

          <form onSubmit={saveProfile} className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Full Name</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Email (read-only)</label>
                <input
                  value={user?.email || ''}
                  disabled
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-sm opacity-80"
                />
              </div>
            </div>

            {isStudent && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Register Number (read-only)</label>
                    <input
                      value={user?.profile?.registerNo || ''}
                      disabled
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-sm opacity-80"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Department / Class (read-only)</label>
                    <input
                      value={
                        user?.profile?.department
                          ? `${user.profile.department} · ${user?.profile?.year || user?.profile?.classId?.name || 'Assigned'}`
                          : user?.profile?.classId?.name || 'Assigned'
                      }
                      disabled
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-2 text-sm opacity-80"
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Phone</label>
                    <input
                      value={form.phone}
                      onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Study Goal</label>
                    <input
                      value={form.studyGoal}
                      onChange={(e) => setForm((f) => ({ ...f, studyGoal: e.target.value }))}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Address</label>
                  <input
                    value={form.address}
                    onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <h3 className="font-display text-sm font-bold">Available Study Hours per Day (FR-PRO-04)</h3>
                  <div className="mt-2 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {DAYS.map(([k, label]) => (
                      <div key={k}>
                        <label className="mb-1 block text-[11px] font-medium text-[var(--ink-muted)]">{label}</label>
                        <input
                          type="number"
                          min="0"
                          max="16"
                          step="0.5"
                          value={form.availability[k] ?? 0}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              availability: { ...f.availability, [k]: e.target.value },
                            }))
                          }
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-2.5 py-1.5 text-sm tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {user?.role === 'faculty' && (
              <div>
                <h3 className="font-display text-sm font-bold">Assigned Classes & Subjects</h3>
                <div className="mt-2 space-y-2">
                  {(user?.assignments || []).map((a) => (
                    <div key={a._id} className="rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-xs">
                      <strong>{a.subjectId?.code} · {a.subjectId?.name}</strong> — {a.classId?.name} (Sem {a.semesterId?.number})
                    </div>
                  ))}
                  {(!user?.assignments || user.assignments.length === 0) && (
                    <p className="text-xs text-[var(--ink-muted)]">No assignments configured yet.</p>
                  )}
                </div>
              </div>
            )}

            <button type="submit" className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold">
              <Save className="h-4 w-4" /> Save Changes
            </button>
          </form>
        </Card>

        <Card opaque className="lg:col-span-5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-violet-600 dark:text-violet-400" />
            <h2 className="font-display text-lg font-bold">Change Password</h2>
          </div>
          {pwMsg && (
            <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              {pwMsg}
            </div>
          )}
          <form onSubmit={handleChangePassword} className="mt-4 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold">Current Password</label>
              <input
                type="password"
                required
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
              />
              {pwErrs.currentPassword && <p className="mt-1 text-xs text-rose-600">{pwErrs.currentPassword}</p>}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">New Password</label>
              <input
                type="password"
                required
                value={pwForm.newPassword}
                onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
                placeholder="Min 8 chars, include letter & number"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm"
              />
              {pwErrs.newPassword && <p className="mt-1 text-xs text-rose-600">{pwErrs.newPassword}</p>}
            </div>
            <button type="submit" className="btn-primary w-full py-2.5 text-sm font-semibold">
              Update Password
            </button>
          </form>
        </Card>
      </div>
    </div>
  );
}
