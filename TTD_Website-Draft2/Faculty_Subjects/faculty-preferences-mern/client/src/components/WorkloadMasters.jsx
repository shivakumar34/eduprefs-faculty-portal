import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Download } from 'lucide-react';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import api from '../utils/api';

const save = (res, fallback) => {
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  const cd = res.headers['content-disposition'] || '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  const plain = /filename="([^"]+)"/i.exec(cd);
  a.download = star ? decodeURIComponent(star[1]) : plain ? plain[1] : fallback;
  a.click();
  URL.revokeObjectURL(url);
};

// Class room, master class and master lab timetables, kept together with the faculty workload downloads.
export default function WorkloadMasters({ params }) {
  const [meta, setMeta] = useState(null);
  const [withSign, setWithSign] = useState(() => { try { return localStorage.getItem('tt-with-sign') !== '0'; } catch { return true; } });
  useEffect(() => { api.get('/timetable/meta', { params }).then((r) => setMeta(r.data.data)).catch(() => {}); }, [params.academicYear, params.semType]); // eslint-disable-line react-hooks/exhaustive-deps

  const get = async (path, q, name) => {
    try { save(await api.get(path, { params: { ...params, ...q, ...(withSign ? {} : { sign: 0 }) }, responseType: 'blob' }), name); }
    catch { toast.error('Download failed (you may not have access to this one)'); }
  };
  const occ = (type) => get('/timetable/occupancy/export', { type }, 'occupancy.xlsx');
  const tt = (type, format, extra = {}) => get('/timetable/export', { type, format, all: 1, ...extra }, `${type}-timetables.${format}`);
  const hasMtech = meta?.classes?.some((c) => c.semKey.startsWith('M.Tech'));

  const B = ({ onClick, children }) => (
    <Button variant="outline" size="sm" onClick={onClick}><Download className="w-4 h-4 mr-1" /> {children}</Button>
  );
  const term = `${params.academicYear} ${params.semType === 'Even' ? 'even' : 'odd'} semester`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Class room, master class and master lab timetables</CardTitle>
        <CardDescription>For {term}. These are the same downloads as on the Timetable page, kept here with the workload sheets.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center gap-1.5 text-sm w-fit">
          <input type="checkbox" checked={withSign} onChange={(e) => { setWithSign(e.target.checked); try { localStorage.setItem('tt-with-sign', e.target.checked ? '1' : '0'); } catch { /* ignore */ } }} />
          Include signatures
        </label>
        <div>
          <div className="text-sm font-medium mb-1.5">Class room timetable (room occupancy)</div>
          <div className="flex flex-wrap gap-2">
            <B onClick={() => occ('both')}>Class + Lab occupancy (Excel)</B>
            <B onClick={() => occ('class')}>Class room occupancy</B>
            <B onClick={() => occ('lab')}>Lab room occupancy</B>
            <Button variant="outline" size="sm" asChild><Link to="/classroom-notice">Class room notice for students</Link></Button>
          </div>
        </div>
        <div>
          <div className="text-sm font-medium mb-1.5">Master class timetable (every section)</div>
          <div className="flex flex-wrap gap-2">
            <B onClick={() => tt('class', 'xlsx', { program: 'be' })}>All BE (Excel)</B>
            <B onClick={() => tt('class', 'pdf', { program: 'be' })}>All BE (PDF)</B>
            {hasMtech && <B onClick={() => tt('class', 'xlsx', { program: 'mtech' })}>All M.Tech (Excel)</B>}
            {hasMtech && <B onClick={() => tt('class', 'pdf', { program: 'mtech' })}>All M.Tech (PDF)</B>}
          </div>
        </div>
        <div>
          <div className="text-sm font-medium mb-1.5">Master lab timetable (every lab room)</div>
          <div className="flex flex-wrap gap-2">
            <B onClick={() => tt('room', 'xlsx')}>All lab rooms (Excel)</B>
            <B onClick={() => tt('room', 'pdf')}>All lab rooms (PDF)</B>
            <B onClick={() => tt('room', 'docx')}>All labs in one Word file</B>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
