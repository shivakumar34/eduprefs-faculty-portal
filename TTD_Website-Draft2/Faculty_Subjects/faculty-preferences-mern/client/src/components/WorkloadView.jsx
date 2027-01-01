import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Download, Upload } from 'lucide-react';
import WorkloadMasters from './WorkloadMasters';
import api from '../utils/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';

const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm';

function saveBlob(res, fallback) {
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  const m = /filename="([^"]+)"/i.exec(res.headers['content-disposition'] || '');
  a.download = m ? m[1] : fallback;
  a.click();
  URL.revokeObjectURL(url);
}

// Department workload tab: one row per IT faculty member for the chosen year and semester, Excel download
// (this semester or odd + even of the year) and upload of the project and admin load.
export default function WorkloadView({ params, canEdit }) {
  const [data, setData] = useState(null);
  const [preview, setPreview] = useState(null); // { rows, faculty } of an uploaded file
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const load = () => {
    setData(null);
    api.get('/timetable/workload', { params }).then((r) => setData(r.data.data)).catch(() => toast.error('Could not load the workload'));
  };
  useEffect(load, [params.academicYear, params.semType]); // eslint-disable-line react-hooks/exhaustive-deps

  const [signs, setSigns] = useState(() => {
    try { return JSON.parse(localStorage.getItem('wl-signs')) || ['tt1', 'tt2', 'hod']; } catch { return ['tt1', 'tt2', 'hod']; }
  });
  const toggleSign = (k) => setSigns((cur) => {
    const n = cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k];
    try { localStorage.setItem('wl-signs', JSON.stringify(n)); } catch { /* ignore */ }
    return n;
  });

  const download = async (semType) => {
    try {
      saveBlob(await api.get('/timetable/workload/export', { params: { ...params, semType: semType || params.semType, signs: signs.join(',') }, responseType: 'blob' }), 'workload.xlsx');
    } catch {
      toast.error('Download failed');
    }
  };

  const [otherDept, setOtherDept] = useState(false);
  const master = async () => {
    try {
      saveBlob(await api.get('/timetable/workload/master', { params: { ...params, dept: otherDept ? 'all' : 'it' }, responseType: 'blob' }), 'master-time-table.xlsx');
    } catch {
      toast.error('Download failed');
    }
  };

  const template = async () => {
    try {
      saveBlob(await api.get('/timetable/workload/template', { params, responseType: 'blob' }), 'admin-and-project-load-template.xlsx');
    } catch {
      toast.error('Download failed');
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    setBusy(true);
    try {
      const r = await api.post('/timetable/workload/preview', fd, { params, headers: { 'Content-Type': 'multipart/form-data' } });
      setPreview({ ...r.data.data, rows: r.data.data.rows.map((x) => ({ ...x })) });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not read the file');
    } finally {
      setBusy(false);
    }
  };

  const apply = async () => {
    const entries = preview.rows.filter((r) => r.facultyId && !r.invalid).map((r) => ({ faculty: r.facultyId, projects: r.projects, others: r.others }));
    if (!entries.length) return toast.error('No row is matched to a faculty member');
    setBusy(true);
    try {
      const r = await api.post('/timetable/workload/commit', { ...params, entries });
      toast.success(`Saved for ${r.data.data.applied} faculty. The individual timetables show the new load.`);
      setPreview(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  const setExcluded = async (id, out) => {
    const cur = new Set(data.rows.filter((r) => r.excluded).map((r) => r.id));
    if (out) cur.add(id); else cur.delete(id);
    try {
      await api.post('/timetable/workload/exclude', { ...params, ids: [...cur] });
      setData((d) => ({ ...d, rows: d.rows.map((r) => (r.id === id ? { ...r, excluded: out } : r)) }));
    } catch {
      toast.error('Could not save');
    }
  };

  const setMatch = (i, id) =>
    setPreview((p) => ({ ...p, rows: p.rows.map((r, k) => (k === i ? { ...r, facultyId: id || null, facultyName: p.faculty.find((f) => f._id === id)?.fullName || null } : r)) }));

  const term = `${params.academicYear || ''}, ${params.semType === 'Even' ? 'even' : 'odd'} semester`;
  const th = 'px-2 py-1.5 text-center font-medium border-b';

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Department workload, {term}</CardTitle>
          <CardDescription>
            Academic load is theory + lab periods from the timetable, plus mentoring. Project and admin load come from the upload (or the individual timetable page). Tick Relieved for faculty who have left; they are left out of the sheet and the download for this term only. The same numbers print in the individual timetables.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => download()}>
            <Download className="w-4 h-4 mr-1" /> This semester (Excel)
          </Button>
          <Button variant="outline" size="sm" onClick={() => download('both')}>
            <Download className="w-4 h-4 mr-1" /> Odd + Even of {params.academicYear} (Excel)
          </Button>
          <div className="flex items-center gap-3 text-sm px-2">
            <span className="text-muted-foreground">Signatures in download:</span>
            {[['tt1', 'TT in-charge 1'], ['tt2', 'TT in-charge 2'], ['hod', 'HOD']].map(([k, label]) => (
              <label key={k} className="flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={signs.includes(k)} onChange={() => toggleSign(k)} /> {label}
              </label>
            ))}
          </div>
          {canEdit && (
            <>
              <Button variant="outline" size="sm" onClick={template}>
                <Download className="w-4 h-4 mr-1" /> Admin and project load template
              </Button>
              <Button size="sm" disabled={busy} onClick={() => fileRef.current?.click()}>
                <Upload className="w-4 h-4 mr-1" /> Upload admin and project load
              </Button>
              <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={onFile} />
            </>
          )}
        </CardContent>
      </Card>

      <WorkloadMasters params={params} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Master time table (notice board)</CardTitle>
          <CardDescription>
            Every faculty member in one sheet for the whole week, with free and occupied periods and the work load. Relieved faculty are left out; faculty with no work are still listed.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center gap-3 flex-wrap">
          <Button variant="outline" size="sm" onClick={master}>
            <Download className="w-4 h-4 mr-1" /> Master time table, {params.semType === 'Even' ? 'even' : 'odd'} semester (Excel)
          </Button>
          <label className="flex items-center gap-1 text-sm cursor-pointer">
            <input type="checkbox" checked={otherDept} onChange={(e) => setOtherDept(e.target.checked)} /> Also include other department faculty who teach here
          </label>
        </CardContent>
      </Card>

      {preview && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Check before saving</CardTitle>
            <CardDescription>
              Blank cells keep the current value. Rows that did not match a faculty member can be matched by hand, otherwise they are skipped. The values apply to {term} only.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground">
                    <th className={th + ' text-left'}>In the file</th>
                    <th className={th + ' text-left'}>Faculty</th>
                    <th className={th}>Project load</th>
                    <th className={th}>Admin / other load</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r, i) => (
                    <tr key={r.row} className="border-b">
                      <td className="px-2 py-1">{r.name}</td>
                      <td className="px-2 py-1">
                        <select className={selectCls + ' w-60'} value={r.facultyId || ''} onChange={(e) => setMatch(i, e.target.value)}>
                          <option value="">Not matched: skip</option>
                          {preview.faculty.map((f) => <option key={f._id} value={f._id}>{f.fullName}</option>)}
                        </select>
                      </td>
                      <td className="px-2 py-1 text-center">{r.invalid ? 'invalid' : r.projects ?? ''}</td>
                      <td className="px-2 py-1 text-center">{r.invalid ? 'invalid' : r.others ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex gap-2 items-center">
              <Button size="sm" disabled={busy} onClick={apply}>Save {preview.rows.filter((r) => r.facultyId && !r.invalid).length} rows</Button>
              <Button size="sm" variant="outline" onClick={() => setPreview(null)}>Cancel</Button>
              {preview.rows.some((r) => !r.facultyId) && <span className="text-xs text-amber-600">{preview.rows.filter((r) => !r.facultyId).length} not matched</span>}
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="pt-4 overflow-x-auto">
          {!data ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground">
                  <th className={th + ' text-left'}>S.No</th>
                  <th className={th + ' text-left'}>Faculty</th>
                  <th className={th}>Theory</th>
                  <th className={th}>Lab</th>
                  <th className={th}>Academic load</th>
                  <th className={th}>Projects</th>
                  <th className={th}>Mentoring</th>
                  <th className={th}>Admin / other</th>
                  <th className={th}>Total</th>
                  {canEdit && <th className={th}>Relieved</th>}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className={'border-b' + (r.excluded ? ' opacity-40' : '')}>
                    <td className="px-2 py-1">{r.sno}</td>
                    <td className="px-2 py-1">{r.name}<span className="text-muted-foreground text-xs"> {r.designation}</span></td>
                    <td className="px-2 py-1 text-center">{r.theory}</td>
                    <td className="px-2 py-1 text-center">{r.practical}</td>
                    <td className="px-2 py-1 text-center font-medium">{r.academic}</td>
                    <td className="px-2 py-1 text-center">{r.projects}</td>
                    <td className="px-2 py-1 text-center">{r.mentor}</td>
                    <td className="px-2 py-1 text-center">{r.others}</td>
                    <td className="px-2 py-1 text-center font-semibold">{r.total}</td>
                    {canEdit && (
                      <td className="px-2 py-1 text-center">
                        <input type="checkbox" checked={!!r.excluded} onChange={(e) => setExcluded(r.id, e.target.checked)} title="Tick to leave this faculty out of the workload sheet for this term" />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
