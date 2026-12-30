import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Save, Search, Trash2, UserCheck, UserX } from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import { Card, ConfirmModal, LoadingState, StatusBadge } from '../../components/ui/Primitives';

const TABS = [
  { key: 'students', label: 'Students' },
  { key: 'faculty', label: 'Faculty' },
  { key: 'structure', label: 'Departments, Classes & Subjects' },
  { key: 'assignments', label: 'Assignments & Enrollment' },
  { key: 'settings', label: 'Thresholds & Rules' },
];

export function AdminManage() {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [tab, setTab] = useState('students');
  const [search, setSearch] = useState(params.get('search') || '');
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [confirmTarget, setConfirmTarget] = useState(null);

  const [newStudent, setNewStudent] = useState({ name: '', email: '', registerNo: '', classId: '' });
  const [newFaculty, setNewFaculty] = useState({ name: '', email: '', employeeNo: '', department: 'CSE' });
  const [newDept, setNewDept] = useState({ code: '', name: '' });
  const [newClass, setNewClass] = useState({ name: '', department: 'CSE', academicYear: '2026-27' });
  const [newSem, setNewSem] = useState({
    number: 5,
    academicYear: '2026-27',
    startDate: '2027-01-10',
    endDate: '2027-05-20',
    isCurrent: false,
  });
  const [newSubject, setNewSubject] = useState({ code: '', name: '', credits: 4, semesterNo: 4 });
  const [newAssign, setNewAssign] = useState({ facultyId: '', subjectId: '', classId: '', semesterId: '' });
  const [enrollForm, setEnrollForm] = useState({ studentIds: [], subjectIds: [], semesterId: '' });

  const studentsQ = useQuery({
    queryKey: ['admin-students', search, page],
    queryFn: async () => (await api.get('/students', { params: { search, page, limit: 20 } })).data,
  });
  const facultyQ = useQuery({
    queryKey: ['admin-faculty'],
    queryFn: async () => (await api.get('/faculty')).data,
  });
  const deptsQ = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get('/departments')).data,
  });
  const classesQ = useQuery({
    queryKey: ['classes'],
    queryFn: async () => (await api.get('/classes')).data,
  });
  const subjectsQ = useQuery({
    queryKey: ['subjects'],
    queryFn: async () => (await api.get('/subjects')).data,
  });
  const semestersQ = useQuery({
    queryKey: ['semesters'],
    queryFn: async () => (await api.get('/semesters')).data,
  });
  const assignsQ = useQuery({
    queryKey: ['assignments'],
    queryFn: async () => (await api.get('/assignments')).data,
  });
  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await api.get('/settings')).data,
  });

  const [settingsDraft, setSettingsDraft] = useState(null);
  const currentSettings = settingsDraft || settingsQ.data?.settings;

  const notify = (ok, e) => {
    setMsg(ok || '');
    setErr(e ? extractErrorMessage(e) : '');
  };

  const studentActionMut = useMutation({
    mutationFn: async ({ id, mode }) => {
      if (mode === 'reactivate') return (await api.patch(`/students/${id}`, { isActive: true })).data;
      return (await api.delete(`/students/${id}${mode === 'permanent' ? '?permanent=true' : ''}`)).data;
    },
    onSuccess: (d) => {
      notify(d.message || 'Student status updated.', null);
      setConfirmTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-students'] });
    },
    onError: (e) => {
      setConfirmTarget(null);
      notify(null, e);
    },
  });

  const facultyActionMut = useMutation({
    mutationFn: async ({ id, active }) =>
      active
        ? (await api.patch(`/faculty/${id}`, { isActive: true })).data
        : (await api.delete(`/faculty/${id}`)).data,
    onSuccess: (d) => {
      notify(d.message || 'Faculty account updated.', null);
      setConfirmTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-faculty'] });
    },
    onError: (e) => {
      setConfirmTarget(null);
      notify(null, e);
    },
  });

  const addStudentMut = useMutation({
    mutationFn: async (p) => (await api.post('/students', p)).data,
    onSuccess: () => {
      notify('Student created and enrolled.', null);
      setNewStudent({ name: '', email: '', registerNo: '', classId: '' });
      qc.invalidateQueries({ queryKey: ['admin-students'] });
    },
    onError: (e) => notify(null, e),
  });

  const addFacultyMut = useMutation({
    mutationFn: async (p) => (await api.post('/faculty', p)).data,
    onSuccess: () => {
      notify('Faculty account created.', null);
      setNewFaculty({ name: '', email: '', employeeNo: '', department: 'CSE' });
      qc.invalidateQueries({ queryKey: ['admin-faculty'] });
    },
    onError: (e) => notify(null, e),
  });

  const addDeptMut = useMutation({
    mutationFn: async (p) => (await api.post('/departments', p)).data,
    onSuccess: () => {
      notify('Department added.', null);
      setNewDept({ code: '', name: '' });
      qc.invalidateQueries({ queryKey: ['departments'] });
    },
    onError: (e) => notify(null, e),
  });

  const addClassMut = useMutation({
    mutationFn: async (p) => (await api.post('/classes', p)).data,
    onSuccess: () => {
      notify('Class created.', null);
      setNewClass({ name: '', department: 'CSE', academicYear: '2026-27' });
      qc.invalidateQueries({ queryKey: ['classes'] });
    },
    onError: (e) => notify(null, e),
  });

  const addSemMut = useMutation({
    mutationFn: async (p) => (await api.post('/semesters', p)).data,
    onSuccess: () => {
      notify('Semester added.', null);
      qc.invalidateQueries({ queryKey: ['semesters'] });
    },
    onError: (e) => notify(null, e),
  });

  const addSubjectMut = useMutation({
    mutationFn: async (p) => (await api.post('/subjects', p)).data,
    onSuccess: () => {
      notify('Subject added.', null);
      setNewSubject({ code: '', name: '', credits: 4, semesterNo: 4 });
      qc.invalidateQueries({ queryKey: ['subjects'] });
    },
    onError: (e) => notify(null, e),
  });

  const addAssignMut = useMutation({
    mutationFn: async (p) => (await api.post('/assignments', p)).data,
    onSuccess: () => {
      notify('Faculty assignment created.', null);
      qc.invalidateQueries({ queryKey: ['assignments'] });
    },
    onError: (e) => notify(null, e),
  });

  const delAssignMut = useMutation({
    mutationFn: async (id) => (await api.delete(`/assignments/${id}`)).data,
    onSuccess: () => {
      notify('Assignment removed.', null);
      qc.invalidateQueries({ queryKey: ['assignments'] });
    },
    onError: (e) => notify(null, e),
  });

  const bulkEnrollMut = useMutation({
    mutationFn: async (p) => (await api.post('/enrollments/bulk', p)).data,
    onSuccess: (d) => {
      notify(`Enrollment complete: ${d.created} new enrollment(s) added (${d.totalRequested} requested).`, null);
      setEnrollForm((f) => ({ ...f, studentIds: [], subjectIds: [] }));
    },
    onError: (e) => notify(null, e),
  });

  const saveSettingsMut = useMutation({
    mutationFn: async (p) => (await api.patch('/settings', p)).data,
    onSuccess: () => {
      notify('Configurable thresholds saved.', null);
      setSettingsDraft(null);
      qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => notify(null, e),
  });

  if (studentsQ.isLoading) return <LoadingState label="Loading management console..." />;

  const students = studentsQ.data?.items || [];
  const totalStudents = studentsQ.data?.total || 0;
  const depts = deptsQ.data?.items || [];
  const classes = classesQ.data?.items || [];
  const subjects = subjectsQ.data?.items || [];
  const semesters = semestersQ.data?.items || [];
  const facultyList = facultyQ.data?.items || [];
  const currentSemId = semesters.find((s) => s.isCurrent)?._id || semesters[0]?._id || '';

  const toggleArr = (arr, id) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold">Users, Academic Structure & Rules</h1>
        <p className="text-sm text-[var(--ink-muted)]">
          Manage students, faculty, departments, classes, semesters, subjects, enrollments, and BR-3 to BR-5 thresholds.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setTab(t.key);
              setMsg('');
              setErr('');
            }}
            className={`rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === t.key
                ? 'bg-[#0058BE] text-white'
                : 'border border-[var(--border-subtle)] bg-[var(--surface-opaque)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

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

      {tab === 'students' && (
        <div className="space-y-5">
          <Card opaque>
            <h2 className="font-display text-base font-bold">Add Student</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addStudentMut.mutate({ ...newStudent, classId: newStudent.classId || classes[0]?._id });
              }}
              className="mt-3 grid gap-3 sm:grid-cols-5"
            >
              <input required placeholder="Full Name" value={newStudent.name} onChange={(e) => setNewStudent((s) => ({ ...s, name: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
              <input required type="email" placeholder="Email" value={newStudent.email} onChange={(e) => setNewStudent((s) => ({ ...s, email: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
              <input required placeholder="Register No" value={newStudent.registerNo} onChange={(e) => setNewStudent((s) => ({ ...s, registerNo: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm uppercase" />
              <select value={newStudent.classId || classes[0]?._id || ''} onChange={(e) => setNewStudent((s) => ({ ...s, classId: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-sm">
                {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
              <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold">
                <Plus className="h-4 w-4" /> Add
              </button>
            </form>
          </Card>

          <Card opaque>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold">Student Directory ({totalStudents})</h2>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search..."
                  className="rounded-xl border border-[var(--border-subtle)] bg-transparent py-1.5 pl-9 pr-3 text-sm"
                />
              </div>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                    <th className="py-2 pr-3">Student</th>
                    <th className="py-2 pr-3">Class</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {students.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold">{s.name}</div>
                        <div className="text-xs text-[var(--ink-muted)]">{s.registerNo} · {s.email}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">{s.className}</td>
                      <td className="py-2.5 pr-3">
                        <StatusBadge status={s.isActive ? 'active' : 'retired'} text={s.isActive ? 'Active' : 'Deactivated'} />
                      </td>
                      <td className="py-2.5 text-right">
                        {s.isActive ? (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ kind: 'student', mode: 'deactivate', id: s.id, name: s.name })}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                          >
                            <UserX className="h-3.5 w-3.5" /> Deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => studentActionMut.mutate({ id: s.id, mode: 'reactivate' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300"
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Reactivate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalStudents > 20 && (
              <div className="mt-4 flex items-center justify-between text-xs text-[var(--ink-muted)]">
                <span>Showing page {page} of {Math.ceil(totalStudents / 20)}</span>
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
                    disabled={page * 20 >= totalStudents}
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
      )}

      {tab === 'faculty' && (
        <div className="space-y-5">
          <Card opaque>
            <h2 className="font-display text-base font-bold">Add Faculty</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addFacultyMut.mutate(newFaculty);
              }}
              className="mt-3 grid gap-3 sm:grid-cols-5"
            >
              <input required placeholder="Full Name" value={newFaculty.name} onChange={(e) => setNewFaculty((s) => ({ ...s, name: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
              <input required type="email" placeholder="Email" value={newFaculty.email} onChange={(e) => setNewFaculty((s) => ({ ...s, email: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
              <input required placeholder="Employee No" value={newFaculty.employeeNo} onChange={(e) => setNewFaculty((s) => ({ ...s, employeeNo: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm uppercase" />
              <input required placeholder="Department" value={newFaculty.department} onChange={(e) => setNewFaculty((s) => ({ ...s, department: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm" />
              <button type="submit" className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold">
                <Plus className="h-4 w-4" /> Add
              </button>
            </form>
          </Card>
          <Card opaque>
            <h2 className="font-display text-base font-bold">Faculty Accounts ({facultyList.length})</h2>
            <div className="mt-3 space-y-2.5">
              {facultyList.map((f) => (
                <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] p-3 text-sm">
                  <div>
                    <div className="font-semibold">{f.name} ({f.employeeNo})</div>
                    <div className="text-xs text-[var(--ink-muted)]">{f.email} · {f.department} · {f.assignments?.length || 0} assignments</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={f.isActive ? 'active' : 'retired'} text={f.isActive ? 'Active' : 'Deactivated'} />
                    {f.isActive ? (
                      <button
                        type="button"
                        onClick={() => setConfirmTarget({ kind: 'faculty', id: f.id, name: f.name, active: false })}
                        className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                      >
                        Deactivate
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => facultyActionMut.mutate({ id: f.id, active: true })}
                        className="rounded-lg border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300"
                      >
                        Reactivate
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'structure' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card opaque>
            <h2 className="font-display text-base font-bold">Departments</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addDeptMut.mutate(newDept);
              }}
              className="mt-3 flex flex-wrap gap-2"
            >
              <input required placeholder="Code (e.g. ECE)" value={newDept.code} onChange={(e) => setNewDept((d) => ({ ...d, code: e.target.value.toUpperCase() }))} className="w-28 rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <input required placeholder="Department Name" value={newDept.name} onChange={(e) => setNewDept((d) => ({ ...d, name: e.target.value }))} className="flex-1 min-w-[160px] rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <button type="submit" className="btn-primary px-3.5 py-2 text-xs font-semibold">Add</button>
            </form>
            <div className="mt-3 space-y-1.5 text-xs">
              {depts.map((d) => (
                <div key={d._id} className="flex justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-2">
                  <span className="font-semibold">{d.code} · {d.name}</span>
                  <StatusBadge status={d.isActive ? 'active' : 'retired'} text={d.isActive ? 'Active' : 'Inactive'} />
                </div>
              ))}
            </div>
          </Card>

          <Card opaque>
            <h2 className="font-display text-base font-bold">Subjects</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addSubjectMut.mutate({ ...newSubject, credits: Number(newSubject.credits), semesterNo: Number(newSubject.semesterNo) });
              }}
              className="mt-3 grid gap-2 sm:grid-cols-2"
            >
              <input required placeholder="Code (e.g. CS405)" value={newSubject.code} onChange={(e) => setNewSubject((s) => ({ ...s, code: e.target.value.toUpperCase() }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <input required placeholder="Subject Name" value={newSubject.name} onChange={(e) => setNewSubject((s) => ({ ...s, name: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <input required type="number" min="1" max="10" value={newSubject.credits} onChange={(e) => setNewSubject((s) => ({ ...s, credits: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" placeholder="Credits" />
              <input required type="number" min="1" max="12" value={newSubject.semesterNo} onChange={(e) => setNewSubject((s) => ({ ...s, semesterNo: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" placeholder="Semester #" />
              <button type="submit" className="btn-primary sm:col-span-2 py-2 text-xs font-semibold">Add Subject</button>
            </form>
            <div className="mt-3 space-y-1.5 text-xs">
              {subjects.map((s) => (
                <div key={s._id} className="flex justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-2">
                  <span className="font-semibold">{s.code} · {s.name}</span>
                  <span>{s.credits} cr · Sem {s.semesterNo}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card opaque>
            <h2 className="font-display text-base font-bold">Classes</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addClassMut.mutate(newClass);
              }}
              className="mt-3 grid gap-2 sm:grid-cols-3"
            >
              <input required placeholder="Name (CSE-C)" value={newClass.name} onChange={(e) => setNewClass((c) => ({ ...c, name: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <input required placeholder="Dept (CSE)" value={newClass.department} onChange={(e) => setNewClass((c) => ({ ...c, department: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <input required placeholder="Year (2026-27)" value={newClass.academicYear} onChange={(e) => setNewClass((c) => ({ ...c, academicYear: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <button type="submit" className="btn-primary sm:col-span-3 py-2 text-xs font-semibold">Add Class</button>
            </form>
            <div className="mt-3 space-y-1.5 text-xs">
              {classes.map((c) => (
                <div key={c._id} className="flex justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-2">
                  <span className="font-semibold">{c.name} ({c.department})</span>
                  <span>{c.academicYear}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card opaque>
            <h2 className="font-display text-base font-bold">Semesters</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addSemMut.mutate({ ...newSem, number: Number(newSem.number) });
              }}
              className="mt-3 grid gap-2 sm:grid-cols-2"
            >
              <input required type="number" min="1" max="12" value={newSem.number} onChange={(e) => setNewSem((s) => ({ ...s, number: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" placeholder="Semester #" />
              <input required placeholder="Academic Year" value={newSem.academicYear} onChange={(e) => setNewSem((s) => ({ ...s, academicYear: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <input required type="date" value={newSem.startDate} onChange={(e) => setNewSem((s) => ({ ...s, startDate: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <input required type="date" value={newSem.endDate} onChange={(e) => setNewSem((s) => ({ ...s, endDate: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-xs" />
              <label className="flex items-center gap-2 text-xs sm:col-span-2">
                <input type="checkbox" checked={newSem.isCurrent} onChange={(e) => setNewSem((s) => ({ ...s, isCurrent: e.target.checked }))} />
                Set as current active semester
              </label>
              <button type="submit" className="btn-primary sm:col-span-2 py-2 text-xs font-semibold">Add Semester</button>
            </form>
            <div className="mt-3 space-y-1.5 text-xs">
              {semesters.map((s) => (
                <div key={s._id} className="flex justify-between rounded-xl border border-[var(--border-subtle)] px-3 py-2">
                  <span className="font-semibold">Semester {s.number} ({s.academicYear})</span>
                  {s.isCurrent && <StatusBadge status="Active" text="Current" />}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {tab === 'assignments' && (
        <div className="space-y-5">
          <Card opaque>
            <h2 className="font-display text-base font-bold">Assign Faculty to Class & Subject</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addAssignMut.mutate({
                  facultyId: newAssign.facultyId || facultyList[0]?.id,
                  subjectId: newAssign.subjectId || subjects[0]?._id,
                  classId: newAssign.classId || classes[0]?._id,
                  semesterId: newAssign.semesterId || currentSemId,
                });
              }}
              className="mt-3 grid gap-2.5 sm:grid-cols-5"
            >
              <select value={newAssign.facultyId || facultyList[0]?.id || ''} onChange={(e) => setNewAssign((a) => ({ ...a, facultyId: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-2.5 py-2 text-xs">
                {facultyList.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <select value={newAssign.subjectId || subjects[0]?._id || ''} onChange={(e) => setNewAssign((a) => ({ ...a, subjectId: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-2.5 py-2 text-xs">
                {subjects.map((s) => <option key={s._id} value={s._id}>{s.code}</option>)}
              </select>
              <select value={newAssign.classId || classes[0]?._id || ''} onChange={(e) => setNewAssign((a) => ({ ...a, classId: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-2.5 py-2 text-xs">
                {classes.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select>
              <select value={newAssign.semesterId || currentSemId} onChange={(e) => setNewAssign((a) => ({ ...a, semesterId: e.target.value }))} className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-2.5 py-2 text-xs">
                {semesters.map((s) => <option key={s._id} value={s._id}>Sem {s.number}</option>)}
              </select>
              <button type="submit" className="btn-primary px-4 py-2 text-xs font-semibold">Assign</button>
            </form>

            <div className="mt-4 space-y-2 text-xs">
              {(assignsQ.data?.items || []).map((a) => (
                <div key={a._id} className="flex items-center justify-between rounded-xl bg-[var(--surface-subtle)] px-3 py-2">
                  <span>
                    <strong>{a.facultyId?.name}</strong> → {a.subjectId?.code} · {a.classId?.name} (Sem {a.semesterId?.number})
                  </span>
                  <button
                    type="button"
                    onClick={() => delAssignMut.mutate(a._id)}
                    className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                    aria-label="Remove assignment"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </Card>

          <Card opaque>
            <h2 className="font-display text-base font-bold">Bulk Student Enrollment (FR-ADM-06)</h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">Select one or more students and subjects to enroll into a semester without duplicates.</p>
            <div className="mt-3 grid gap-4 md:grid-cols-2">
              <div>
                <div className="mb-1.5 text-xs font-semibold">Students ({enrollForm.studentIds.length} selected)</div>
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[var(--border-subtle)] p-2 text-xs">
                  {students.filter((s) => s.isActive).map((s) => (
                    <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-[var(--surface-subtle)]">
                      <input
                        type="checkbox"
                        checked={enrollForm.studentIds.includes(s.id)}
                        onChange={() => setEnrollForm((f) => ({ ...f, studentIds: toggleArr(f.studentIds, s.id) }))}
                      />
                      <span>{s.name} ({s.registerNo})</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-xs font-semibold">Subjects ({enrollForm.subjectIds.length} selected)</div>
                <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-[var(--border-subtle)] p-2 text-xs">
                  {subjects.map((sub) => (
                    <label key={sub._id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 hover:bg-[var(--surface-subtle)]">
                      <input
                        type="checkbox"
                        checked={enrollForm.subjectIds.includes(sub._id)}
                        onChange={() => setEnrollForm((f) => ({ ...f, subjectIds: toggleArr(f.subjectIds, sub._id) }))}
                      />
                      <span>{sub.code} · {sub.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                value={enrollForm.semesterId || currentSemId}
                onChange={(e) => setEnrollForm((f) => ({ ...f, semesterId: e.target.value }))}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3 py-2 text-xs"
              >
                {semesters.map((s) => <option key={s._id} value={s._id}>Semester {s.number} ({s.academicYear})</option>)}
              </select>
              <button
                type="button"
                disabled={bulkEnrollMut.isPending || enrollForm.studentIds.length === 0 || enrollForm.subjectIds.length === 0}
                onClick={() =>
                  bulkEnrollMut.mutate({
                    studentIds: enrollForm.studentIds,
                    subjectIds: enrollForm.subjectIds,
                    semesterId: enrollForm.semesterId || currentSemId,
                  })
                }
                className="btn-primary px-4 py-2 text-xs font-semibold"
              >
                Enroll Selected Students
              </button>
            </div>
          </Card>
        </div>
      )}

      {tab === 'settings' && currentSettings && (
        <Card opaque>
          <h2 className="font-display text-base font-bold">Configurable Thresholds (BR-3 to BR-5)</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveSettingsMut.mutate({
                excellentMin: Number(currentSettings.excellentMin),
                goodMin: Number(currentSettings.goodMin),
                atRiskMax: Number(currentSettings.atRiskMax),
                attendanceThreshold: Number(currentSettings.attendanceThreshold),
                dropFlagThreshold: Number(currentSettings.dropFlagThreshold),
              });
            }}
            className="mt-4 grid max-w-2xl gap-4 sm:grid-cols-3"
          >
            {[
              ['excellentMin', 'Excellent Min'],
              ['goodMin', 'Good Min'],
              ['atRiskMax', 'At Risk Below'],
              ['attendanceThreshold', 'Attendance Threshold %'],
              ['dropFlagThreshold', 'Mark Drop Flag (pts)'],
            ].map(([key, label]) => (
              <div key={key}>
                <label className="mb-1 block text-xs font-semibold">{label}</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={currentSettings[key]}
                  onChange={(e) => setSettingsDraft({ ...currentSettings, [key]: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-transparent px-3 py-2 text-sm tabular-nums"
                />
              </div>
            ))}
            <div className="sm:col-span-3">
              <button type="submit" className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold">
                <Save className="h-4 w-4" /> Save Thresholds
              </button>
            </div>
          </form>
        </Card>
      )}

      <ConfirmModal
        open={Boolean(confirmTarget)}
        title={confirmTarget?.kind === 'faculty' ? 'Deactivate Faculty Account' : 'Deactivate Student Account'}
        message={`Are you sure you want to deactivate ${confirmTarget?.name}? Records with academic history are preserved and never permanently deleted (BR-8).`}
        confirmLabel="Deactivate Account"
        danger
        loading={studentActionMut.isPending || facultyActionMut.isPending}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => {
          if (confirmTarget.kind === 'faculty') {
            facultyActionMut.mutate({ id: confirmTarget.id, active: false });
          } else {
            studentActionMut.mutate({ id: confirmTarget.id, mode: 'deactivate' });
          }
        }}
      />
    </div>
  );
}
