import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Save, UploadCloud } from 'lucide-react';
import { api, extractErrorMessage } from '../../services/api';
import { Card, ErrorState, LoadingState, StatusBadge } from '../../components/ui/Primitives';

export function FacultyDataEntry() {
  const qc = useQueryClient();
  const [selectedSubject, setSelectedSubject] = useState('');
  const [edits, setEdits] = useState({});
  const [saveMsg, setSaveMsg] = useState('');
  const [saveErr, setSaveErr] = useState('');
  const [csvFile, setCsvFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [importResult, setImportResult] = useState(null);

  const recordsQ = useQuery({
    queryKey: ['records', 'faculty'],
    queryFn: async () => (await api.get('/records', { params: { includeEnrolled: 'true' } })).data,
  });

  const saveMut = useMutation({
    mutationFn: async ({ markEntries, attEntries }) => {
      if (markEntries.length) await api.put('/records', { entries: markEntries });
      if (attEntries.length) await api.put('/attendance', { entries: attEntries });
    },
    onSuccess: () => {
      setSaveMsg('Marks and attendance saved, audited, and predictions refreshed.');
      setSaveErr('');
      setEdits({});
      qc.invalidateQueries({ queryKey: ['records', 'faculty'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
    },
    onError: (err) => {
      setSaveMsg('');
      setSaveErr(extractErrorMessage(err));
    },
  });

  const handlePreviewCsv = async (file) => {
    setCsvFile(file);
    setImportResult(null);
    setSaveErr('');
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const { data } = await api.post('/records/import?preview=true', fd);
      setPreview(data);
    } catch (err) {
      setPreview(null);
      setSaveErr(extractErrorMessage(err));
    }
  };

  const handleCommitCsv = async () => {
    if (!csvFile) return;
    const fd = new FormData();
    fd.append('file', csvFile);
    try {
      const { data } = await api.post('/records/import', fd);
      setImportResult(data);
      setPreview(null);
      qc.invalidateQueries({ queryKey: ['records', 'faculty'] });
      qc.invalidateQueries({ queryKey: ['analytics'] });
    } catch (err) {
      setSaveErr(extractErrorMessage(err));
    }
  };

  if (recordsQ.isLoading) return <LoadingState label="Loading marks grid..." />;
  if (recordsQ.isError) return <ErrorState message="Could not load records." onRetry={() => recordsQ.refetch()} />;

  const allItems = recordsQ.data?.items || [];
  const subjects = [...new Map(allItems.filter((r) => r.subjectId).map((r) => [r.subjectId._id, r.subjectId])).values()];
  const activeSubj = selectedSubject || subjects[0]?._id || '';
  const rows = allItems.filter((r) => r.subjectId?._id === activeSubj);

  const getVal = (row, field, fallback) => {
    return edits[row._id]?.[field] !== undefined ? edits[row._id][field] : (fallback ?? '');
  };

  const setCell = (rowId, field, value) => {
    setEdits((prev) => ({
      ...prev,
      [rowId]: { ...(prev[rowId] || {}), [field]: value },
    }));
  };

  const parseOptMark = (raw) => {
    if (raw === '' || raw === null || raw === undefined) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : NaN;
  };

  const validateRow = (row) => {
    const internal = parseOptMark(getVal(row, 'internal', row.internal));
    const assignment = parseOptMark(getVal(row, 'assignment', row.assignment));
    const previous = parseOptMark(getVal(row, 'previous', row.previous));
    const finalMark = parseOptMark(getVal(row, 'final', row.final));
    const heldRaw = getVal(row, 'held', row.classesHeld);
    const attRaw = getVal(row, 'attended', row.classesAttended);
    const held = heldRaw === '' ? 0 : Number(heldRaw);
    const attended = attRaw === '' ? 0 : Number(attRaw);
    const errs = [];
    if (internal !== undefined && (Number.isNaN(internal) || internal < 0 || internal > 100)) errs.push('Internal 0–100');
    if (assignment !== undefined && (Number.isNaN(assignment) || assignment < 0 || assignment > 100)) errs.push('Asgn 0–100');
    if (previous !== undefined && (Number.isNaN(previous) || previous < 0 || previous > 100)) errs.push('Prev 0–100');
    if (finalMark !== undefined && (Number.isNaN(finalMark) || finalMark < 0 || finalMark > 100)) errs.push('Final 0–100');
    if (Number.isNaN(held) || Number.isNaN(attended) || held < 0 || attended < 0 || attended > held) errs.push('Attended ≤ Held');
    return errs;
  };

  const hasAnyError = rows.some((r) => validateRow(r).length > 0);

  const handlePublish = () => {
    if (hasAnyError) {
      setSaveErr('Please fix highlighted validation errors before saving.');
      return;
    }
    const markEntries = [];
    const attEntries = [];
    for (const r of rows) {
      const rowEdit = edits[r._id];
      if (!rowEdit) continue;
      const entry = {
        studentId: r.studentId?._id,
        subjectId: r.subjectId?._id,
        semesterId: r.semesterId?._id,
      };
      let hasMark = false;
      for (const field of ['internal', 'assignment', 'previous', 'final']) {
        if (rowEdit[field] !== undefined) {
          entry[field] = rowEdit[field] === '' ? null : Number(rowEdit[field]);
          hasMark = true;
        }
      }
      if (hasMark) markEntries.push(entry);
      if (rowEdit.held !== undefined || rowEdit.attended !== undefined) {
        attEntries.push({
          studentId: r.studentId?._id,
          subjectId: r.subjectId?._id,
          semesterId: r.semesterId?._id,
          held: Number(getVal(r, 'held', r.classesHeld) || 0),
          attended: Number(getVal(r, 'attended', r.classesAttended) || 0),
        });
      }
    }
    if (markEntries.length === 0 && attEntries.length === 0) return;
    saveMut.mutate({ markEntries, attEntries });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold">Fast Marks & Attendance Entry</h1>
          <p className="text-sm text-[var(--ink-muted)]">
            Inline validation (0–100 marks, attended ≤ held) or Appendix B bulk CSV import.
          </p>
        </div>
        <button
          type="button"
          onClick={handlePublish}
          disabled={saveMut.isPending || Object.keys(edits).length === 0 || hasAnyError}
          className="btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold"
        >
          <Save className="h-4 w-4" /> Publish Marks
        </button>
      </div>

      {saveMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {saveMsg}
        </div>
      )}
      {saveErr && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
          {saveErr}
        </div>
      )}

      <Card opaque>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <select
            value={activeSubj}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-opaque)] px-3.5 py-2 text-sm font-semibold"
            aria-label="Select assigned subject"
          >
            {subjects.map((s) => (
              <option key={s._id} value={s._id}>{s.code} · {s.name}</option>
            ))}
          </select>
          <span className="text-xs text-[var(--ink-muted)]">Tip: Tab across cells to enter quickly</span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs text-[var(--ink-muted)]">
                <th className="py-2.5 pr-3 font-semibold">Reg. No.</th>
                <th className="py-2.5 pr-3 font-semibold">Student Name</th>
                <th className="py-2.5 px-1.5 font-semibold">Prev (0–100)</th>
                <th className="py-2.5 px-1.5 font-semibold">Internal</th>
                <th className="py-2.5 px-1.5 font-semibold">Assignment</th>
                <th className="py-2.5 px-1.5 font-semibold">Final</th>
                <th className="py-2.5 px-1.5 font-semibold">Attended</th>
                <th className="py-2.5 px-1.5 font-semibold">Held</th>
                <th className="py-2.5 pl-3 font-semibold">Validation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] tabular-nums">
              {rows.map((r) => {
                const errs = validateRow(r);
                const invalidInt = (() => {
                  const v = parseOptMark(getVal(r, 'internal', r.internal));
                  return v !== undefined && (Number.isNaN(v) || v > 100 || v < 0);
                })();
                const invalidAsgn = (() => {
                  const v = parseOptMark(getVal(r, 'assignment', r.assignment));
                  return v !== undefined && (Number.isNaN(v) || v > 100 || v < 0);
                })();
                const invalidPrev = (() => {
                  const v = parseOptMark(getVal(r, 'previous', r.previous));
                  return v !== undefined && (Number.isNaN(v) || v > 100 || v < 0);
                })();
                const invalidFinal = (() => {
                  const v = parseOptMark(getVal(r, 'final', r.final));
                  return v !== undefined && (Number.isNaN(v) || v > 100 || v < 0);
                })();
                const invalidAtt = Number(getVal(r, 'attended', r.classesAttended) || 0) > Number(getVal(r, 'held', r.classesHeld) || 0);
                return (
                  <tr key={r._id}>
                    <td className="py-3 pr-3 font-mono text-xs">{r.registerNo}</td>
                    <td className="py-3 pr-3 font-semibold">{r.studentId?.name}</td>
                    <td className="py-3 px-1.5">
                      <input
                        type="number"
                        aria-label={`Previous marks for ${r.registerNo}`}
                        value={getVal(r, 'previous', r.previous)}
                        onChange={(e) => setCell(r._id, 'previous', e.target.value)}
                        className={`w-[72px] rounded-xl border px-2 py-1.5 text-sm ${invalidPrev ? 'border-rose-500 ring-1 ring-rose-500' : 'border-[var(--border-subtle)]'}`}
                      />
                    </td>
                    <td className="py-3 px-1.5">
                      <input
                        type="number"
                        aria-label={`Internal marks for ${r.registerNo}`}
                        value={getVal(r, 'internal', r.internal)}
                        onChange={(e) => setCell(r._id, 'internal', e.target.value)}
                        className={`w-[72px] rounded-xl border px-2 py-1.5 text-sm ${invalidInt ? 'border-rose-500 ring-1 ring-rose-500' : 'border-[var(--border-subtle)]'}`}
                      />
                    </td>
                    <td className="py-3 px-1.5">
                      <input
                        type="number"
                        aria-label={`Assignment marks for ${r.registerNo}`}
                        value={getVal(r, 'assignment', r.assignment)}
                        onChange={(e) => setCell(r._id, 'assignment', e.target.value)}
                        className={`w-[72px] rounded-xl border px-2 py-1.5 text-sm ${invalidAsgn ? 'border-rose-500 ring-1 ring-rose-500' : 'border-[var(--border-subtle)]'}`}
                      />
                    </td>
                    <td className="py-3 px-1.5">
                      <input
                        type="number"
                        aria-label={`Final marks for ${r.registerNo}`}
                        value={getVal(r, 'final', r.final)}
                        onChange={(e) => setCell(r._id, 'final', e.target.value)}
                        className={`w-[72px] rounded-xl border px-2 py-1.5 text-sm ${invalidFinal ? 'border-rose-500 ring-1 ring-rose-500' : 'border-[var(--border-subtle)]'}`}
                      />
                    </td>
                    <td className="py-3 px-1.5">
                      <input
                        type="number"
                        aria-label={`Classes attended for ${r.registerNo}`}
                        value={getVal(r, 'attended', r.classesAttended)}
                        onChange={(e) => setCell(r._id, 'attended', e.target.value)}
                        className={`w-[70px] rounded-xl border px-2 py-1.5 text-sm ${invalidAtt ? 'border-rose-500 ring-1 ring-rose-500' : 'border-[var(--border-subtle)]'}`}
                      />
                    </td>
                    <td className="py-3 px-1.5">
                      <input
                        type="number"
                        aria-label={`Classes held for ${r.registerNo}`}
                        value={getVal(r, 'held', r.classesHeld)}
                        onChange={(e) => setCell(r._id, 'held', e.target.value)}
                        className="w-[70px] rounded-xl border border-[var(--border-subtle)] px-2 py-1.5 text-sm"
                      />
                    </td>
                    <td className="py-3 pl-3">
                      {errs.length === 0 ? (
                        <StatusBadge status="Active" text="Valid" />
                      ) : (
                        <StatusBadge status="High" text={errs[0]} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Appendix B CSV Upload & Preview */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card opaque className="lg:col-span-5">
          <h2 className="font-display text-lg font-bold">CSV Bulk Upload (Appendix B)</h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Required headers:{' '}
            <code className="break-all rounded bg-[var(--surface-subtle)] px-1 py-0.5 text-[11px]">
              registerNo,subjectCode,semester,internal,assignment,classesHeld,classesAttended
            </code>
          </p>
          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--surface-subtle)]/60 p-8 text-center hover:border-blue-500">
            <UploadCloud className="h-8 w-8 text-blue-600" />
            <span className="text-sm font-semibold">
              {csvFile ? csvFile.name : 'Choose CSV file or drop here'}
            </span>
            <span className="text-xs text-[var(--ink-muted)]">Max 5 MB · Preview before import</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => handlePreviewCsv(e.target.files?.[0])}
            />
          </label>
        </Card>

        <Card opaque className="lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold">CSV Preview & Error Report</h2>
              <p className="text-xs text-[var(--ink-muted)]">
                {preview
                  ? `${preview.validCount} valid rows ready · ${preview.rejectedCount} rows require correction`
                  : importResult
                  ? `Imported: ${importResult.created} created, ${importResult.updated} updated, ${importResult.rejectedCount} rejected.`
                  : 'Upload a CSV file to validate rows before saving.'}
              </p>
            </div>
            {preview && preview.validCount > 0 && (
              <button
                type="button"
                onClick={handleCommitCsv}
                className="btn-primary px-4 py-2 text-xs font-semibold"
              >
                Import {preview.validCount} Valid Rows
              </button>
            )}
          </div>

          {preview?.rejectedRows?.length > 0 && (
            <div className="mt-4 space-y-2">
              {preview.rejectedRows.map((errRow) => (
                <div
                  key={errRow.row}
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <strong>Row {errRow.row} ({errRow.registerNo || 'unknown'}):</strong> {errRow.reason}
                  </span>
                </div>
              ))}
            </div>
          )}

          {importResult && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Import complete: {importResult.created} created, {importResult.updated} updated, {importResult.rejectedCount} rejected.
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
