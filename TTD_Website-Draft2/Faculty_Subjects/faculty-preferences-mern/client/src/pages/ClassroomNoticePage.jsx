import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import api from '../utils/api';

const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
const yearOptions = (current) => {
  const start = Number(String(current).slice(0, 4)) || new Date().getFullYear();
  return [start - 3, start - 2, start - 1, start, start + 1, start + 2].map((y) => `${y}-${y + 1}`);
};

export default function ClassroomNoticePage() {
  const [sel, setSel] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tt-term')) || { academicYear: '', semType: '' }; } catch { return { academicYear: '', semType: '' }; }
  });
  const [data, setData] = useState(null);
  const [all, setAll] = useState(false); // also list scheme electives that have no periods yet
  const [signs, setSigns] = useState(() => {
    try { return JSON.parse(localStorage.getItem('cn-signs')) || { tt1: true, tt2: true, hod: true }; } catch { return { tt1: true, tt2: true, hod: true }; }
  });

  useEffect(() => {
    if (sel.academicYear && sel.semType) return;
    api.get('/timetable/meta').then((r) => setSel({ academicYear: r.data.data.academicYear, semType: r.data.data.semType }));
  }, [sel.academicYear, sel.semType]);

  useEffect(() => {
    if (!sel.academicYear || !sel.semType) return;
    setData(null);
    api.get('/timetable/classroom-notice', { params: { ...sel, all: all ? 1 : 0 } }).then((r) => setData(r.data.data)).catch(() => setData({ error: true }));
  }, [sel.academicYear, sel.semType, sel.firstYear, all]);

  const change = (v) => {
    setSel(v);
    try { localStorage.setItem('tt-term', JSON.stringify(v)); } catch { /* ignore */ }
  };
  const tick = (k) => {
    const next = { ...signs, [k]: !signs[k] };
    setSigns(next);
    try { localStorage.setItem('cn-signs', JSON.stringify(next)); } catch { /* ignore */ }
  };

  const download = async (format) => {
    try {
      const picked = ['tt1', 'tt2', 'hod'].filter((k) => signs[k]).join(',');
      const res = await api.get('/timetable/classroom-notice/export', { params: { ...sel, format, signs: picked, all: all ? 1 : 0 }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = /filename="([^"]+)"/i.exec(res.headers['content-disposition'] || '')?.[1] || `class-room-notice.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed');
    }
  };

  const loaded = data && !data.error;
  const noRoom = loaded ? data.sections.filter((s) => s.tentative) : [];
  return (
    <DashboardLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Class room notice</h1>
          <select className={selectCls + ' w-36'} value={sel.academicYear} onChange={(e) => change({ ...sel, academicYear: e.target.value })}>
            {yearOptions(sel.academicYear).map((y) => <option key={y}>{y}</option>)}
          </select>
          <select className={selectCls + ' w-36'} value={sel.semType} onChange={(e) => change({ ...sel, semType: e.target.value })}>
            <option value="Odd">Odd semester</option>
            <option value="Even">Even semester</option>
          </select>
          <label className="flex items-center gap-1.5 text-sm" title="First year is taught by the Humanities department, so it is left out unless you tick this">
            <input type="checkbox" checked={sel.firstYear === '1'} onChange={(e) => change({ ...sel, firstYear: e.target.checked ? '1' : '' })} /> Include first year
          </label>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Notice for students</CardTitle>
            <CardDescription>
              Page 1: section and class room. Then the class rooms of the electives, and one page for every section showing where it sits in each period; a section without a fixed room comes last. It is made from the class timetables and the class rooms saved in Timetable settings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <span className="text-muted-foreground">Signatures:</span>
              {[['tt1', 'TT in-charge 1', 'ttIncharge'], ['tt2', 'TT in-charge 2', 'ttIncharge2'], ['hod', 'HOD', 'hod']].map(([k, label, f]) => (
                <label key={k} className="flex items-center gap-1.5">
                  <input type="checkbox" checked={!!signs[k]} onChange={() => tick(k)} /> {label}
                  {loaded && !data.signatures[f] && <span className="text-xs text-muted-foreground">(none saved)</span>}
                </label>
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={all} onChange={() => setAll(!all)} /> Also list the electives of the scheme that have no period yet (room shows TBA)
            </label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => download('pdf')} disabled={!loaded}><Download className="w-4 h-4 mr-1" /> PDF (to send)</Button>
              <Button size="sm" variant="outline" onClick={() => download('docx')} disabled={!loaded}><Download className="w-4 h-4 mr-1" /> Word</Button>
              <Button size="sm" variant="outline" onClick={() => download('xlsx')} disabled={!loaded}><Download className="w-4 h-4 mr-1" /> Excel</Button>
            </div>
            {data?.error && <p className="text-sm text-destructive">Could not load this term.</p>}
            {loaded && !all && data.missingElectives?.length > 0 && (
              <p className="text-sm text-amber-700">
                Not in the notice because they have no period in the class timetables: {data.missingElectives.map((m) => `${m.name} (${m.label})`).join('; ')}. Tick the box above to list them with room TBA.
              </p>
            )}
            {loaded && noRoom.length > 0 && (
              <p className="text-sm text-amber-700">
                No fixed room: {noRoom.map((s) => s.label).join(', ')}. {noRoom.length > 1 ? 'They are' : 'It is'} printed as tentative with the room of every period on the last pages. Give each of its periods a room in the timetable.
              </p>
            )}
          </CardContent>
        </Card>

        {loaded && (
          <>
            <Card>
              <CardHeader><CardTitle className="text-base">Section and class room</CardTitle></CardHeader>
              <CardContent>
                <table className="text-sm border w-full max-w-md">
                  <thead className="bg-muted"><tr><th className="border p-1.5 text-left">S. No</th><th className="border p-1.5 text-left">Section</th><th className="border p-1.5 text-left">Class room</th></tr></thead>
                  <tbody>
                    {data.sections.map((s, i) => (
                      <tr key={s.label}><td className="border p-1.5">{i + 1}</td><td className="border p-1.5">{s.label}</td><td className="border p-1.5 font-medium">{s.tentative ? 'Tentative' : s.room}</td></tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-base">Elective class rooms</CardTitle></CardHeader>
              <CardContent>
                {!data.electives.length ? (
                  <p className="text-sm text-muted-foreground">No elective periods in the class timetables of this term yet.</p>
                ) : (
                  <table className="text-sm border w-full">
                    <thead className="bg-muted"><tr><th className="border p-1.5 text-left">Elective</th><th className="border p-1.5 text-left">Subject</th><th className="border p-1.5 text-left">Section</th><th className="border p-1.5 text-left">Day</th><th className="border p-1.5 text-left">Room</th></tr></thead>
                    <tbody>
                      {data.electives.flatMap((t) => t.subjects.flatMap((sub) => sub.groups.flatMap((g) => g.rows.map((r, i) => (
                        <tr key={`${t.label}-${sub.name}-${g.title}-${i}`}>
                          <td className="border p-1.5">{t.label}</td>
                          <td className="border p-1.5 whitespace-pre-line">{sub.name}</td>
                          <td className="border p-1.5">{g.title} {g.text}</td>
                          <td className="border p-1.5">{r.when}</td>
                          <td className="border p-1.5 font-medium">{r.room}</td>
                        </tr>
                      )))))}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
