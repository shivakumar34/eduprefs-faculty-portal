import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Download, Save } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { useAuth } from '../contexts/AuthContext';
import api from '../utils/api';

const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm';

// First-year lab faculty list for the Humanities & Sciences department: section -> our faculty who take its labs.
export default function FirstYearLabsPage() {
  const { can } = useAuth();
  const canEdit = can('timetable');
  const [sel, setSel] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tt-term')) || { academicYear: '', semType: '' }; } catch { return { academicYear: '', semType: '' }; }
  });
  const [data, setData] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (sel.academicYear && sel.semType) return;
    api.get('/timetable/meta').then((r) => setSel({ academicYear: r.data.data.academicYear, semType: r.data.data.semType }));
  }, [sel.academicYear, sel.semType]);

  useEffect(() => {
    if (!sel.academicYear || !sel.semType) return;
    setData(null); setDirty(false); setLoadError('');
    api.get('/timetable/first-year-labs', { params: { academicYear: sel.academicYear, semType: sel.semType } })
      .then((r) => setData(r.data.data))
      .catch((e) => setLoadError(e.response ? `Server answered ${e.response.status}${e.response.data?.message ? `: ${e.response.data.message}` : ' (no details)'}` : `No answer from the server (${e.message}). If the server was idle, wait a minute and retry.`));
  }, [sel.academicYear, sel.semType, tries]);

  const initials = (n = '') => n.replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s*/i, '').split(/[\s.]+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('');
  const edit = (fn) => { setDirty(true); setData(fn); };
  const setRow = (sec, i, patch) =>
    edit((d) => {
      const list = (d.rows[sec] || []).map((e) => ({ ...e }));
      list[i] = { ...list[i], ...patch };
      const short = { ...d.short };
      if (patch.id && !short[patch.id]) short[patch.id] = initials(d.faculty.find((f) => f._id === patch.id)?.fullName);
      return { ...d, rows: { ...d.rows, [sec]: list }, short };
    });
  const addRow = (sec) => edit((d) => ({ ...d, rows: { ...d.rows, [sec]: [...(d.rows[sec] || []), { id: '', subject: (d.rows[sec] || []).slice(-1)[0]?.subject || '' }] } }));
  const delRow = (sec, i) => edit((d) => ({ ...d, rows: { ...d.rows, [sec]: d.rows[sec].filter((_, k) => k !== i) } }));
  const [newDept, setNewDept] = useState({ name: '', count: 1 });
  const addDept = () => {
    const name = newDept.name.trim().toUpperCase().replace(/\s+/g, '-');
    if (!name) return;
    const names = Number(newDept.count) > 1 ? Array.from({ length: Number(newDept.count) }, (_, i) => `${name}-${i + 1}`) : [name];
    edit((d) => {
      const sections = [...d.sections];
      const rows = { ...d.rows };
      names.forEach((n) => { if (!sections.includes(n)) { sections.push(n); rows[n] = []; } });
      return { ...d, sections, rows };
    });
    setNewDept({ name: '', count: 1 });
  };
  const delSection = (sec) => edit((d) => { const rows = { ...d.rows }; delete rows[sec]; return { ...d, sections: d.sections.filter((x) => x !== sec), rows }; });
  const fillFromTimetable = async () => {
    let t = {};
    try { t = (await api.get('/timetable/first-year-labs/from-timetable', { params: { academicYear: sel.academicYear, semType: sel.semType, _t: Date.now() } })).data.data || {}; } catch { return; }
    if (!Object.keys(t).length) return toast.info('No first-year lab periods with faculty in the timetable yet (tick "Include first year" there and enter the labs)');
    edit((d) => {
      const short = { ...d.short };
      const sections = [...d.sections];
      Object.entries(t).forEach(([sec, list]) => {
        if (!sections.includes(sec)) sections.push(sec);
        list.forEach((e) => { if (!short[e.id]) short[e.id] = initials(d.faculty.find((f) => f._id === e.id)?.fullName); });
      });
      return { ...d, sections, rows: { ...d.rows, ...t }, short };
    });
    toast.success('Filled from the timetable. Check and press Save.');
  };
  const save = async () => {
    try {
      await api.put('/timetable/first-year-labs', { ...sel, sections: data.sections, rows: data.rows, short: data.short });
      setDirty(false);
      toast.success('Saved');
    } catch {
      toast.error('Save failed');
    }
  };
  const download = async () => {
    try {
      if (dirty && canEdit) await save();
      const res = canEdit && data
        ? await api.post('/timetable/first-year-labs/export', { academicYear: sel.academicYear, semType: sel.semType, sections: data.sections, rows: data.rows, short: data.short }, { responseType: 'blob' })
        : await api.get('/timetable/first-year-labs/export', { params: { academicYear: sel.academicYear, semType: sel.semType, _t: Date.now() }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = /filename="([^"]+)"/i.exec(res.headers['content-disposition'] || '')?.[1] || 'First year faculty list.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed');
    }
  };

  const used = (id) => (data?.faculty || []).find((f) => f._id === id);
  const shortOf = (id) => data.short[id] ?? initials(used(id)?.fullName);
  const ids = data ? [...new Set(Object.values(data.rows).flat().map((e) => e.id).filter(Boolean))] : [];

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">First-year lab faculty</h1>
          <select className={selectCls + ' w-36'} value={sel.semType} onChange={(e) => setSel({ ...sel, semType: e.target.value })}>
            <option value="Odd">Odd semester</option>
            <option value="Even">Even semester</option>
          </select>
          {canEdit && <Button size="sm" onClick={save} disabled={!dirty}><Save className="w-4 h-4 mr-1" /> Save</Button>}
          {canEdit && <Button variant="outline" size="sm" onClick={fillFromTimetable} title="Take the faculty from the first-year lab periods entered in the timetable">Fill from timetable</Button>}
          <Button variant="outline" size="sm" onClick={download}><Download className="w-4 h-4 mr-1" /> Download Excel</Button>
        </div>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">List for the H&amp;S department</CardTitle>
            <CardDescription>For each first-year section add the subject and the faculty who take that lab (a section can have several subjects; a faculty row left without a subject goes under the subject above it). Add other departments below. Their mail and phone come from their accounts. The Excel has the same layout as the I SEM Faculty List.</CardDescription>
          </CardHeader>
          <CardContent>
            {loadError ? (
              <div className="space-y-2 text-sm"><p className="text-destructive">{loadError}</p><Button size="sm" variant="outline" onClick={() => setTries((t) => t + 1)}>Retry</Button></div>
            ) : !data ? <p className="text-sm text-muted-foreground">Loading…</p> : (
              <div className="space-y-3">
                <datalist id="fy-subjects">{(data.hints || []).map((h) => <option key={h} value={h} />)}</datalist>
                <div className="overflow-x-auto">
                  <table className="text-sm border-collapse w-full min-w-[640px]">
                    <thead><tr className="bg-muted"><th className="border p-2 w-24">Section</th><th className="border p-2">Subject</th><th className="border p-2">Faculty</th>{canEdit && <th className="border p-2 w-10" />}</tr></thead>
                    <tbody>
                      {data.sections.map((sec) => {
                        const list = data.rows[sec] || [];
                        const n = Math.max(list.length, 1);
                        return Array.from({ length: n }, (_, i) => {
                          const e = list[i];
                          return (
                            <tr key={sec + i}>
                              {i === 0 && (
                                <td rowSpan={n + (canEdit ? 1 : 0)} className="border p-2 font-semibold text-center align-top">
                                  {sec}
                                  {canEdit && <button className="block mx-auto text-[11px] text-red-600 mt-1" onClick={() => confirm(`Remove ${sec} from the list?`) && delSection(sec)}>remove</button>}
                                </td>
                              )}
                              <td className="border p-1">
                                {canEdit ? <input list="fy-subjects" className={selectCls + ' w-full text-xs'} placeholder={(list.slice(0, i).reverse().find((x) => x.subject)?.subject) || 'Subject'} value={e?.subject || ''} disabled={!e} onChange={(ev) => setRow(sec, i, { subject: ev.target.value })} /> : <span className="text-xs">{e?.subject}</span>}
                              </td>
                              <td className="border p-1">
                                {canEdit ? (
                                  <select className={selectCls + ' w-full text-xs'} value={e?.id || ''} disabled={!e} onChange={(ev) => setRow(sec, i, { id: ev.target.value })}>
                                    <option value="">—</option>
                                    {data.faculty.map((f) => <option key={f._id} value={f._id}>{f.fullName}</option>)}
                                  </select>
                                ) : e?.id ? <span className="text-xs">{shortOf(e.id)}: {used(e.id)?.fullName}</span> : null}
                              </td>
                              {canEdit && <td className="border p-1 text-center">{e && <button className="text-red-600" title="Remove this row" onClick={() => delRow(sec, i)}>✕</button>}</td>}
                            </tr>
                          );
                        }).concat(canEdit ? [<tr key={sec + 'add'}><td colSpan={3} className="border p-1"><button className="text-xs text-primary underline" onClick={() => addRow(sec)}>+ add faculty / subject to {sec}</button></td></tr>] : []);
                      })}
                    </tbody>
                  </table>
                </div>
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">Add a department:</span>
                    <input className={selectCls + ' w-32'} placeholder="e.g. CIVIL, MECH" value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} />
                    <label className="flex items-center gap-1 text-xs">sections <input type="number" min="1" max="8" className={selectCls + ' w-16'} value={newDept.count} onChange={(e) => setNewDept({ ...newDept, count: e.target.value })} /></label>
                    <Button size="sm" variant="outline" onClick={addDept}>Add</Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
        {data && canEdit && ids.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Short names</CardTitle>
              <CardDescription>Shown before the name in the Excel, like “GSR: Dr. G. Sagar”.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-3">
              {ids.map((id) => (
                <label key={id} className="flex items-center gap-2 text-xs">
                  <input className="h-8 w-16 rounded-md border border-input bg-background px-2 text-sm uppercase" value={shortOf(id)} maxLength={8}
                    onChange={(e) => { setDirty(true); setData((d) => ({ ...d, short: { ...d.short, [id]: e.target.value } })); }} />
                  {used(id)?.fullName}
                </label>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
