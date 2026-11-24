import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import { toast } from 'sonner';
import api from '../utils/api';
import { getAcademicYear } from '../utils/academicYear';
import { Card, CardContent } from './ui/card';
import { Button } from './ui/button';
import { FileSpreadsheet, Download, Upload, X, AlertTriangle, CheckCircle2, Plus, Minus } from 'lucide-react';

// Reads the "Allocation" sheet: row 1-2 are headers, from row 3 each row is a faculty.
// Columns A-D identify the faculty, every other non-empty cell is a chosen subject.
const parseSheet = async (file) => {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const ws = wb.Sheets['Allocation'] || wb.Sheets[wb.SheetNames.find((n) => /alloc/i.test(n))];
  if (!ws) throw new Error('Sheet named "Allocation" not found. Use the downloaded template.');
  const grid = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', blankrows: false });
  return grid.slice(2).map((r, i) => ({
    row: i + 3,
    facultyId: String(r[0] ?? '').trim(),
    name: String(r[1] ?? '').trim(),
    email: String(r[2] ?? '').trim(),
    entries: r.slice(4).map((x) => String(x ?? '').trim()).filter(Boolean),
  })).filter((r) => r.name || r.email || r.facultyId || r.entries.length);
};

const AllocationSheetImport = ({ form, onApplied }) => {
  const fileRef = useRef(null);
  const [rows, setRows] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const academicYear = getAcademicYear();

  const downloadTemplate = async () => {
    const id = toast.loading('Preparing template...');
    try {
      const res = await api.get(`/allocations/template/${form._id}`, { params: { academicYear }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Allocation_Template_${form.name.replace(/[^a-zA-Z0-9]/g, '_')}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Template downloaded', { id });
    } catch {
      toast.error('Could not download the template', { id });
    }
  };

  const downloadReport = async () => {
    const id = toast.loading('Preparing allocation sheet...');
    try {
      const res = await api.get(`/allocations/report/${form._id}`, { params: { academicYear }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Subject_Allocation_${academicYear}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Allocation sheet downloaded', { id });
    } catch {
      toast.error('Could not download the allocation sheet', { id });
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const parsed = await parseSheet(file);
      if (parsed.length === 0) throw new Error('No faculty rows found in the sheet.');
      const res = await api.post(`/allocations/import/${form._id}/preview`, { rows: parsed, academicYear });
      setRows(parsed);
      setPreview(res.data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message || 'Could not read the sheet');
    } finally {
      setBusy(false);
    }
  };

  const close = () => { setPreview(null); setRows(null); };

  const confirm = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/allocations/import/${form._id}/commit`, { rows, academicYear, confirm: true });
      toast.success(res.data.message);
      close();
      onApplied?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save the allocation');
    } finally {
      setBusy(false);
    }
  };

  const t = preview?.totals;
  return (
    <>
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4 flex flex-col md:flex-row md:items-center gap-4">
          <FileSpreadsheet className="w-6 h-6 text-emerald-600 shrink-0" />
          <div className="flex-1">
            <h3 className="font-semibold text-slate-800 m-0">Allocate using an Excel sheet</h3>
            <p className="text-sm text-slate-500 mt-1 mb-0">
              Download the template (faculty rows, subject dropdowns by program and semester), fill it, upload it.
              You will see a preview first. Nothing is saved until you confirm.
            </p>
          </div>
          <Button variant="outline" onClick={downloadReport} className="border-indigo-300 text-indigo-700"><FileSpreadsheet className="w-4 h-4 mr-2" /> Allocation sheet</Button>
          <Button variant="outline" onClick={downloadTemplate}><Download className="w-4 h-4 mr-2" /> Template</Button>
          <Button onClick={() => fileRef.current?.click()} disabled={busy}><Upload className="w-4 h-4 mr-2" /> Upload sheet</Button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={onFile} />
        </CardContent>
      </Card>

      {preview && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b">
              <h2 className="text-lg font-bold m-0">Check allocation before saving</h2>
              <button onClick={close} className="p-1 hover:bg-slate-100 rounded"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
                {[['Faculty in sheet', t.faculty, 'text-slate-800'], ['To add', t.add, 'text-emerald-700'], ['To remove', t.remove, 'text-red-700'], ['Unchanged', t.unchanged, 'text-slate-500']].map(([l, v, c]) => (
                  <div key={l} className="border rounded-lg p-3"><div className={`text-2xl font-bold ${c}`}>{v}</div><div className="text-xs text-slate-500">{l}</div></div>
                ))}
              </div>

              {preview.errors.length > 0 && (
                <div className="border border-red-200 bg-red-50 rounded-lg p-3">
                  <p className="font-semibold text-red-800 m-0 flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> Fix these in the sheet and upload again ({preview.errors.length})</p>
                  <ul className="text-sm text-red-700 mt-2 mb-0 list-disc pl-5">
                    {preview.errors.map((e, i) => <li key={i}>{e.row ? `Row ${e.row}: ` : ''}{e.message}</li>)}
                  </ul>
                </div>
              )}
              {preview.warnings.length > 0 && (
                <div className="border border-amber-200 bg-amber-50 rounded-lg p-3">
                  <p className="font-semibold text-amber-800 m-0">Please note ({preview.warnings.length}) - you can still confirm</p>
                  <ul className="text-sm text-amber-700 mt-2 mb-0 list-disc pl-5">
                    {preview.warnings.map((w, i) => <li key={i}>{w.row ? `Row ${w.row}: ` : ''}{w.message}</li>)}
                  </ul>
                </div>
              )}

              {(preview.changes.add.length > 0 || preview.changes.remove.length > 0) && (
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left"><tr><th className="p-2 w-24">Change</th><th className="p-2">Faculty</th><th className="p-2">Subject</th></tr></thead>
                    <tbody>
                      {preview.changes.add.map((c, i) => (
                        <tr key={`a${i}`} className="bg-emerald-50/50 border-t"><td className="p-2 text-emerald-700 font-medium"><Plus className="w-3 h-3 inline" /> Add</td><td className="p-2">{c.teacher}</td><td className="p-2">{c.code} - {c.subject}</td></tr>
                      ))}
                      {preview.changes.remove.map((c, i) => (
                        <tr key={`r${i}`} className="bg-red-50/60 border-t"><td className="p-2 text-red-700 font-medium"><Minus className="w-3 h-3 inline" /> Remove</td><td className="p-2">{c.teacher}</td><td className="p-2">{c.code} - {c.subject}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="border rounded-lg overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left"><tr><th className="p-2">Faculty</th><th className="p-2">Subjects after saving</th><th className="p-2 w-20 text-right">Credits</th></tr></thead>
                  <tbody>
                    {preview.perFaculty.map((f) => (
                      <tr key={f.teacherId} className="border-t align-top">
                        <td className="p-2 font-medium">{f.name}</td>
                        <td className="p-2">{f.subjects.length ? f.subjects.map((s) => s.code).join(', ') : <span className="text-slate-400">none</span>}</td>
                        <td className="p-2 text-right">{f.credits}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {preview.uncovered.length > 0 && (
                <div className="border rounded-lg p-3 bg-slate-50">
                  <p className="font-semibold text-slate-700 m-0">Subjects with no faculty after this ({preview.uncovered.length})</p>
                  <p className="text-sm text-slate-600 mt-1 mb-0">{preview.uncovered.map((u) => u.code).join(', ')}</p>
                </div>
              )}
            </div>
            <div className="p-4 border-t flex items-center justify-end gap-3">
              {!preview.errors.length && !preview.canConfirm && (
                <span className="text-sm text-slate-500 mr-auto flex items-center gap-1"><CheckCircle2 className="w-4 h-4" /> No changes compared with the current allocation.</span>
              )}
              <Button variant="outline" onClick={close}>Cancel</Button>
              <Button onClick={confirm} disabled={!preview.canConfirm || busy} className="bg-emerald-600 hover:bg-emerald-700">
                {busy ? 'Saving...' : `Confirm and allocate (${t.add} add, ${t.remove} remove)`}
              </Button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default AllocationSheetImport;
