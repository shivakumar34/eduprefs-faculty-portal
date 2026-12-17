import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Download, Save } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { useAuth } from '../contexts/AuthContext';
import api from '../utils/api';

const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
const SLOTS = 4;

// First-year lab faculty list for the Humanities & Sciences department: section -> our faculty who take its labs.
export default function FirstYearLabsPage() {
  const { can } = useAuth();
  const canEdit = can('timetable');
  const [sel, setSel] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tt-term')) || { academicYear: '', semType: '' }; } catch { return { academicYear: '', semType: '' }; }
  });
  const [data, setData] = useState(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (sel.academicYear && sel.semType) return;
    api.get('/timetable/meta').then((r) => setSel({ academicYear: r.data.data.academicYear, semType: r.data.data.semType }));
  }, [sel.academicYear, sel.semType]);

  useEffect(() => {
    if (!sel.academicYear || !sel.semType) return;
    setData(null); setDirty(false);
    api.get('/timetable/first-year-labs', { params: sel }).then((r) => setData(r.data.data)).catch(() => toast.error('Could not load'));
  }, [sel.academicYear, sel.semType]);

  const setCell = (sec, i, id) => {
    setDirty(true);
    setData((d) => {
      const list = [...(d.rows[sec] || [])];
      while (list.length < SLOTS) list.push('');
      list[i] = id;
      const short = { ...d.short };
      if (id && !short[id]) short[id] = initials(d.faculty.find((f) => f._id === id)?.fullName);
      return { ...d, rows: { ...d.rows, [sec]: list.filter(Boolean) }, short };
    });
  };
  const initials = (n = '') => n.replace(/^(Dr|Mr|Mrs|Ms|Prof)\.?\s*/i, '').split(/[\s.]+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('');

  const fillFromTimetable = () => {
    const t = data.fromTimetable || {};
    if (!Object.keys(t).length) return toast.info('No first-year lab periods with faculty in the timetable yet');
    setDirty(true);
    setData((d) => {
      const short = { ...d.short };
      Object.values(t).flat().forEach((id) => { if (!short[id]) short[id] = initials(d.faculty.find((f) => f._id === id)?.fullName); });
      return { ...d, rows: { ...d.rows, ...Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.slice(0, SLOTS)])) }, short };
    });
    toast.success('Filled from the timetable. Check and press Save.');
  };
  const save = async () => {
    try {
      await api.put('/timetable/first-year-labs', { ...sel, rows: data.rows, short: data.short });
      setDirty(false);
      toast.success('Saved');
    } catch {
      toast.error('Save failed');
    }
  };
  const download = async () => {
    try {
      if (dirty && canEdit) await save();
      const res = await api.get('/timetable/first-year-labs/export', { params: sel, responseType: 'blob' });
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
  const ids = data ? [...new Set(Object.values(data.rows).flat())] : [];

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
            <CardDescription>Pick the faculty who take the labs of each first-year section (up to {SLOTS}). Their mail and phone come from their accounts. The Excel has the same layout as the I SEM Faculty List.</CardDescription>
          </CardHeader>
          <CardContent>
            {!data ? <p className="text-sm text-muted-foreground">Loading…</p> : (
              <div className="overflow-x-auto">
                <table className="text-sm border-collapse w-full min-w-[720px]">
                  <thead><tr className="bg-muted"><th className="border p-2 w-20">Section</th>{Array.from({ length: SLOTS }, (_, i) => <th key={i} className="border p-2">Faculty {i + 1}</th>)}</tr></thead>
                  <tbody>
                    {data.sections.map((sec) => (
                      <tr key={sec}>
                        <td className="border p-2 font-semibold text-center">{sec}</td>
                        {Array.from({ length: SLOTS }, (_, i) => {
                          const id = data.rows[sec]?.[i] || '';
                          return (
                            <td key={i} className="border p-1">
                              {canEdit ? (
                                <select className={selectCls + ' w-full text-xs'} value={id} onChange={(e) => setCell(sec, i, e.target.value)}>
                                  <option value="">—</option>
                                  {data.faculty.map((f) => <option key={f._id} value={f._id}>{f.fullName}</option>)}
                                </select>
                              ) : id ? <span className="text-xs">{shortOf(id)}: {used(id)?.fullName}</span> : null}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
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
