import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Download, Plus, Trash2 } from 'lucide-react';
import { DashboardLayout } from '../components/DashboardLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { useAuth } from '../contexts/AuthContext';
import api from '../utils/api';

const selectCls = 'h-9 rounded-md border border-input bg-background px-2 text-sm';
const inputCls = 'h-8 rounded-md border border-input bg-background px-2 text-xs w-full';
const SECS = ['IT-1', 'IT-2', 'IT-3'];
const yearOptions = (current) => {
  const start = Number(String(current).slice(0, 4)) || new Date().getFullYear();
  return [start - 3, start - 2, start - 1, start, start + 1, start + 2].map((y) => `${y}-${y + 1}`);
};
const kindLabel = (r) => (r.type === 'core' ? 'CORE' : r.type === 'pe' || r.type === 'oe' ? r.group || 'ELECTIVE' : r.type === 'project' ? 'PROJECT' : 'LAB');

// One coordinator: pick a department faculty (phone and mail come with the account) or type someone from another department.
function PersonCell({ value, faculty, canEdit, onChange }) {
  const v = value || {};
  const mode = v.faculty ? `f:${v.faculty}` : v.name || v.phone || v.email ? 'other' : '';
  const [other, setOther] = useState(false);
  const typing = other || mode === 'other';
  if (!canEdit) {
    return v.name ? <div className="text-xs"><div className="font-medium">{v.name}</div><div className="text-muted-foreground">{v.phone} {v.email}</div></div> : null;
  }
  return (
    <div className="space-y-1 min-w-[170px]">
      <select
        className={selectCls + ' w-full text-xs h-8'}
        value={typing ? 'other' : mode}
        onChange={(e) => {
          const x = e.target.value;
          if (x === '') { setOther(false); onChange(null); }
          else if (x === 'other') setOther(true);
          else { setOther(false); onChange({ faculty: x.slice(2) }); }
        }}
      >
        <option value="">Not assigned</option>
        {faculty.map((f) => <option key={f._id} value={`f:${f._id}`}>{f.fullName}</option>)}
        <option value="other">Other (type name)</option>
      </select>
      {typing && (
        <>
          <input className={inputCls} placeholder="Name" defaultValue={v.name || ''} onBlur={(e) => e.target.value !== (v.name || '') && onChange({ ...v, faculty: undefined, name: e.target.value })} />
          <input className={inputCls} placeholder="Phone" defaultValue={v.phone || ''} onBlur={(e) => e.target.value !== (v.phone || '') && onChange({ ...v, faculty: undefined, phone: e.target.value })} />
          <input className={inputCls} placeholder="Mail ID" defaultValue={v.email || ''} onBlur={(e) => e.target.value !== (v.email || '') && onChange({ ...v, faculty: undefined, email: e.target.value })} />
        </>
      )}
      {!typing && v.name && <div className="text-[11px] text-muted-foreground leading-tight">{v.phone}<br />{v.email}</div>}
    </div>
  );
}

function AddCourse({ blocks, firstYear, onSave, onCancel }) {
  const [f, setF] = useState({ semKey: blocks[0]?.semKey || firstYear, code: '', title: '', type: 'core', group: '', sections: {} });
  const sems = [...new Set([...blocks.map((b) => b.semKey), firstYear])];
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Add a course by hand</CardTitle>
        <CardDescription>For courses that are not in the class timetables (for example the first-year course taught by our faculty).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <select className={selectCls} value={f.semKey} onChange={(e) => set('semKey', e.target.value)}>{sems.map((s) => <option key={s} value={s}>{s} SEM</option>)}</select>
          <select className={selectCls} value={f.type} onChange={(e) => set('type', e.target.value)}>
            <option value="core">Core</option><option value="pe">Professional elective</option><option value="oe">Open elective</option><option value="lab">Lab</option><option value="project">Project</option>
          </select>
          <input className={selectCls + ' w-24'} placeholder="Group (PE-4)" value={f.group} onChange={(e) => set('group', e.target.value)} />
          <input className={selectCls + ' w-28'} placeholder="Course code" value={f.code} onChange={(e) => set('code', e.target.value)} />
          <input className={selectCls + ' w-72'} placeholder="Title of the course" value={f.title} onChange={(e) => set('title', e.target.value)} />
        </div>
        <div className="grid sm:grid-cols-3 gap-2">
          {SECS.map((s) => (
            <textarea key={s} rows={2} className="rounded-md border border-input bg-background px-2 py-1 text-xs" placeholder={`Section ${s} faculty (one per line)`} value={f.sections[s] || ''} onChange={(e) => set('sections', { ...f.sections, [s]: e.target.value })} />
          ))}
        </div>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => onSave(f)}>Add course</Button>
          <Button size="sm" variant="outline" onClick={onCancel}>Cancel</Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function CourseCoordinatorsPage() {
  const { can } = useAuth();
  const canEdit = can('timetable');
  const [sel, setSel] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tt-term')) || { academicYear: '', semType: '' }; } catch { return { academicYear: '', semType: '' }; }
  });
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (sel.academicYear && sel.semType) return;
    api.get('/timetable/meta').then((r) => setSel({ academicYear: r.data.data.academicYear, semType: r.data.data.semType }));
  }, [sel.academicYear, sel.semType]);

  const load = () => {
    if (!sel.academicYear || !sel.semType) return;
    setData(null);
    api.get('/timetable/course-coordinators', { params: sel }).then((r) => setData(r.data.data)).catch(() => toast.error('Could not load the course coordinators'));
  };
  useEffect(load, [sel.academicYear, sel.semType]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (v) => {
    setSel(v);
    try { localStorage.setItem('tt-term', JSON.stringify(v)); } catch { /* ignore */ }
  };

  const patchRow = (key, fn) => setData((d) => ({ ...d, blocks: d.blocks.map((b) => ({ ...b, rows: b.rows.map((r) => (r.key === key ? fn(r) : r)) })) }));

  const save = async (row, dept, college) => {
    try {
      const r = await api.post('/timetable/course-coordinators/entry', { ...sel, key: row.key, dept, college });
      patchRow(row.key, (x) => ({ ...x, dept: r.data.data.dept, college: r.data.data.college }));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save');
    }
  };

  const addCourse = async (course) => {
    try {
      await api.post('/timetable/course-coordinators/manual', { ...sel, course });
      setAdding(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add');
    }
  };
  const removeCourse = async (key) => {
    await api.post('/timetable/course-coordinators/manual', { ...sel, remove: key });
    load();
  };

  const download = async () => {
    try {
      const res = await api.get('/timetable/course-coordinators/export', { params: sel, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = /filename="([^"]+)"/i.exec(res.headers['content-disposition'] || '')?.[1] || 'course-coordinators.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed');
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">Course coordinators</h1>
          <select className={selectCls + ' w-36'} value={sel.academicYear} onChange={(e) => change({ ...sel, academicYear: e.target.value })}>
            {yearOptions(sel.academicYear).map((y) => <option key={y}>{y}</option>)}
          </select>
          <select className={selectCls + ' w-36'} value={sel.semType} onChange={(e) => change({ ...sel, semType: e.target.value })}>
            <option value="Odd">Odd semester</option>
            <option value="Even">Even semester</option>
          </select>
          <Button variant="outline" size="sm" onClick={download}><Download className="w-4 h-4 mr-1" /> Download Excel</Button>
          {canEdit && <Button variant="outline" size="sm" onClick={() => setAdding(true)}><Plus className="w-4 h-4 mr-1" /> Add a course</Button>}
        </div>
        <p className="text-sm text-muted-foreground">Courses and section faculty come from the class timetables of the chosen year and semester. Pick the department coordinator and the college-level coordinator for each course; phone and mail fill in from the faculty account.</p>

        {adding && data && <AddCourse blocks={data.blocks} firstYear={data.firstYear} onSave={addCourse} onCancel={() => setAdding(false)} />}

        {!data ? (
          <p className="text-sm text-muted-foreground">Loading...</p>
        ) : data.blocks.every((b) => !b.rows.length) ? (
          <p className="text-sm text-muted-foreground">No courses yet for this term. Allot the class timetables first.</p>
        ) : (
          data.blocks.filter((b) => b.rows.length).map((b) => (
            <Card key={b.semKey}>
              <CardHeader><CardTitle className="text-base">{b.semKey} SEM</CardTitle></CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-foreground text-xs">
                      <th className="text-left px-2 py-1">Type</th>
                      <th className="text-left px-2 py-1">Code</th>
                      <th className="text-left px-2 py-1">Course</th>
                      {b.program === 'M.Tech' ? <th className="text-left px-2 py-1">AI&amp;ROB</th> : SECS.map((s) => <th key={s} className="text-left px-2 py-1">{s}</th>)}
                      <th className="text-left px-2 py-1">Dept coordinator</th>
                      <th className="text-left px-2 py-1">
                        College-level coordinator
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r) => {
                      const all = r.sections.ALL;
                      const joined = Object.values(r.sections).flat();
                      return (
                        <tr key={r.key} className="border-t align-top">
                          <td className="px-2 py-1 text-xs font-medium">{kindLabel(r)}</td>
                          <td className="px-2 py-1 text-xs">{r.code}</td>
                          <td className="px-2 py-1">
                            {r.title}
                            {r.manual && canEdit && <button className="ml-2 text-red-600 align-middle" title="Remove this course" onClick={() => removeCourse(r.key)}><Trash2 className="w-3 h-3 inline" /></button>}
                          </td>
                          {b.program === 'M.Tech' || (all && !SECS.some((s) => r.sections[s])) ? (
                            <td className="px-2 py-1 text-xs whitespace-pre-line" colSpan={b.program === 'M.Tech' ? 1 : 3}>{[...new Set(joined)].join('\n')}</td>
                          ) : (
                            SECS.map((s) => <td key={s} className="px-2 py-1 text-xs whitespace-pre-line">{[...(r.sections[s] || []), ...(all || [])].join('\n')}</td>)
                          )}
                          <td className="px-2 py-1"><PersonCell value={r.dept} faculty={data.faculty} canEdit={canEdit} onChange={(p) => save(r, p, r.college)} /></td>
                          <td className="px-2 py-1">
                            <PersonCell value={r.college} faculty={data.faculty} canEdit={canEdit} onChange={(p) => save(r, r.dept, p)} />
                            {canEdit && r.dept && !r.college && <button className="text-[11px] text-primary underline" onClick={() => save(r, r.dept, r.dept)}>same as dept</button>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </DashboardLayout>
  );
}
