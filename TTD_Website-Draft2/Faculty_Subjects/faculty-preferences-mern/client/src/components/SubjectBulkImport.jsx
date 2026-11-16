import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { FileUp, Download, Loader2, AlertTriangle } from 'lucide-react';
import api from '../utils/api';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card';
import { parseScheme, buildSubjects } from '../utils/schemeParser';
import { parseDeptList } from '../utils/departments';
import { downloadSubjectTemplate, subjectsFromSheet, markExisting, toPayload } from '../utils/subjectImport';

const inputCls = 'w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-400';

const typeOf = (s) => (s.professionalElective ? 'pe' : s.projectWork ? 'project' : 'core');

export default function SubjectBulkImport({ existingSubjects, onClose, onImported }) {
  const fileRef = useRef(null);
  const parsedRef = useRef(null); // parsed PDF, kept so options can be changed without re-reading
  const [fileName, setFileName] = useState('');
  const [isPdf, setIsPdf] = useState(false);
  const [program, setProgram] = useState('B.E/B.Tech');
  const [mergeLabs, setMergeLabs] = useState(true);
  const [rows, setRows] = useState([]);
  const [warnings, setWarnings] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const build = (parsed, opts) => {
    const res = buildSubjects(parsed, opts);
    setRows(markExisting(res.subjects, existingSubjects));
    setWarnings(res.warnings);
  };

  const handleFile = async (file) => {
    if (!file) return;
    setBusy(true);
    setError('');
    setRows([]);
    setWarnings([]);
    setFileName(file.name);
    try {
      if (/\.pdf$/i.test(file.name)) {
        setIsPdf(true);
        const { extractPdfPages } = await import('../utils/pdfText');
        const pages = await extractPdfPages(file);
        const parsed = parseScheme(pages);
        parsedRef.current = parsed;
        if (parsed.rows.length === 0 && parsed.peLists.length === 0) {
          setError('No course tables found. Is this a scanned image PDF? Try the Excel template instead.');
          return;
        }
        setProgram(parsed.program);
        build(parsed, { program: parsed.program, mergeLabs });
      } else if (/\.(xlsx|xls|csv)$/i.test(file.name)) {
        setIsPdf(false);
        parsedRef.current = null;
        const res = await subjectsFromSheet(file);
        setRows(markExisting(res.subjects, existingSubjects));
        setWarnings(res.warnings);
      } else {
        setError('Please choose a PDF, Excel (.xlsx/.xls) or CSV file.');
      }
    } catch (e) {
      console.error(e);
      setError('Could not read this file. Try the Excel template instead.');
    } finally {
      setBusy(false);
    }
  };

  const rebuild = (nextProgram, nextMerge) => {
    if (parsedRef.current) build(parsedRef.current, { program: nextProgram, mergeLabs: nextMerge });
  };

  const update = (i, patch) => setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const setType = (i, t) =>
    update(i, {
      professionalElective: t === 'pe',
      projectWork: t === 'project',
      peGroupName: t === 'pe' ? rows[i].peGroupName : '',
    });

  const selected = rows.filter((r) => r.selected);
  const allSelected = rows.length > 0 && rows.every((r) => r.selected);

  const handleImport = async () => {
    const invalid = selected.find((s) => !s.code?.trim() || !s.name?.trim() || !s.semesterNumber);
    if (invalid) {
      toast.error('Every selected row needs a code, a name and a semester');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post('/subjects/bulk', { subjects: selected.map(toPayload) });
      toast.success(res.data.message);
      if (res.data.errors?.length) {
        toast.error(`${res.data.errors.length} row(s) failed: ${res.data.errors.map((e) => e.code).join(', ')}`);
      }
      await onImported();
      onClose();
    } catch {
      /* api interceptor already shows the error */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <Card className="max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl">
        <CardHeader className="border-b flex flex-row items-start justify-between pb-4">
          <div>
            <CardTitle className="text-xl">Import subjects</CardTitle>
            <CardDescription>
              Upload a scheme of instruction PDF (or an Excel/CSV file), review the list, then import.
            </CardDescription>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full w-8 h-8 text-slate-500">
            ✕
          </Button>
        </CardHeader>

        <CardContent className="pt-5 space-y-4 overflow-y-auto">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
            <Button onClick={() => fileRef.current?.click()} disabled={busy}>
              {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <FileUp className="w-4 h-4 mr-2" />}
              Choose scheme PDF / Excel
            </Button>
            <Button variant="outline" onClick={downloadSubjectTemplate}>
              <Download className="w-4 h-4 mr-2" /> Excel template
            </Button>
            {fileName && <span className="text-sm text-slate-500">{fileName}</span>}
          </div>

          {isPdf && rows.length > 0 && (
            <div className="flex flex-wrap items-center gap-6 rounded-lg border bg-slate-50 p-3 text-sm">
              <label className="flex items-center gap-2">
                Program
                <select
                  className={inputCls + ' !w-auto'}
                  value={program}
                  onChange={(e) => {
                    setProgram(e.target.value);
                    rebuild(e.target.value, mergeLabs);
                  }}
                >
                  <option>B.E/B.Tech</option>
                  <option>M.Tech</option>
                </select>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={mergeLabs}
                  onChange={(e) => {
                    setMergeLabs(e.target.checked);
                    rebuild(program, e.target.checked);
                  }}
                />
                Merge each lab into its theory course ("X &amp; Lab", credits added)
              </label>
              <span className="text-xs text-slate-500">Changing these options rebuilds the list and resets edits.</span>
            </div>
          )}

          {error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}

          {warnings.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 space-y-1">
              {warnings.map((w) => (
                <div key={w} className="flex gap-2">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {w}
                </div>
              ))}
            </div>
          )}

          {rows.length > 0 && (
            <div className="rounded-lg border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-100 text-left text-xs uppercase text-slate-600">
                  <tr>
                    <th className="p-2 w-8">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={(e) => setRows((rs) => rs.map((r) => ({ ...r, selected: e.target.checked })))}
                      />
                    </th>
                    <th className="p-2 w-14">Sem</th>
                    <th className="p-2 w-28">Code</th>
                    <th className="p-2">Subject name</th>
                    <th className="p-2 w-20">Credits</th>
                    <th className="p-2 w-36">Type</th>
                    <th className="p-2 w-44">PE group</th>
                    <th className="p-2 w-36">Offered to</th>
                    <th className="p-2 w-56">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={`${r.code}-${i}`} className={`border-t ${r.selected ? '' : 'bg-slate-50 text-slate-400'}`}>
                      <td className="p-2">
                        <input type="checkbox" checked={r.selected} onChange={(e) => update(i, { selected: e.target.checked })} />
                      </td>
                      <td className="p-2">
                        <input
                          className={inputCls}
                          value={r.semesterNumber ?? ''}
                          onChange={(e) => {
                            const n = Number(e.target.value) || null;
                            update(i, { semesterNumber: n, semester: n ? (n % 2 ? 'Odd' : 'Even') : '' });
                          }}
                        />
                      </td>
                      <td className="p-2">
                        <input className={inputCls} value={r.code} onChange={(e) => update(i, { code: e.target.value.toUpperCase() })} />
                      </td>
                      <td className="p-2">
                        <input className={inputCls} value={r.name} onChange={(e) => update(i, { name: e.target.value })} />
                      </td>
                      <td className="p-2">
                        <input className={inputCls} value={r.credits ?? ''} onChange={(e) => update(i, { credits: e.target.value })} />
                      </td>
                      <td className="p-2">
                        <select className={inputCls} value={typeOf(r)} onChange={(e) => setType(i, e.target.value)}>
                          <option value="core">Core</option>
                          <option value="pe">Prof. Elective</option>
                          <option value="project">Project Work</option>
                        </select>
                      </td>
                      <td className="p-2">
                        {r.professionalElective ? (
                          <input className={inputCls} value={r.peGroupName} onChange={(e) => update(i, { peGroupName: e.target.value })} />
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="p-2">
                        <input
                          className={inputCls}
                          placeholder="e.g. EEE, ECE"
                          value={(r.offeredTo || []).join(', ')}
                          onChange={(e) => update(i, { offeredTo: parseDeptList(e.target.value) })}
                        />
                      </td>
                      <td className="p-2 space-x-1">
                        {r.notes.map((n) => (
                          <Badge key={n} variant="outline" className="whitespace-normal text-[11px]">
                            {n}
                          </Badge>
                        ))}
                        {r.description && <span className="text-xs text-slate-400">{r.description}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>

        <div className="border-t p-4 flex items-center justify-between gap-3">
          <span className="text-sm text-slate-500">
            {rows.length > 0 ? `${selected.length} of ${rows.length} selected. Existing codes are never overwritten.` : 'No file loaded yet.'}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={handleImport} disabled={busy || selected.length === 0}>
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Import {selected.length || ''} subject{selected.length === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
