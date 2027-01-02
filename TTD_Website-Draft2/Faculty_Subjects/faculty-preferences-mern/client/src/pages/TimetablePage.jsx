import { Link } from 'react-router-dom';
import { FreeFacultyDialog } from '../components/FreeFacultyDialog';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { DashboardLayout } from '../components/DashboardLayout';
import api from '../utils/api';
import { useAuth } from '../contexts/AuthContext';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Badge } from '../components/ui/badge';
import { toast } from 'sonner';
import { Trash2, Pencil, AlertTriangle, X, Download, Upload, ArrowUp, ArrowDown } from 'lucide-react';
import * as XLSX from 'xlsx';
import { DEPARTMENT_OPTIONS } from '../utils/departments';

const KIND_LABEL = {
  theory: 'Theory',
  lab: 'Lab',
  project: 'Project',
  elective: 'Elective (several subjects in the same period)',
  activity: 'Activity (library, sports...)',
  external: 'Other dept / First Year (blocked)',
  blocked: 'Blocked',
  mentoring: 'Mentoring hour (class + mentor)',
};

const KIND_COLOR = {
  theory: 'bg-blue-50 border-blue-200',
  lab: 'bg-emerald-50 border-emerald-200',
  project: 'bg-violet-50 border-violet-200',
  elective: 'bg-cyan-50 border-cyan-200',
  activity: 'bg-amber-50 border-amber-200',
  external: 'bg-rose-50 border-rose-200',
  blocked: 'bg-rose-50 border-rose-200',
  mentoring: 'bg-amber-50 border-amber-200',
};

const selectCls =
  'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring';

const initialsOf = (name = '') => name.replace(/^(Dr|Mr|Mrs|Ms)\.?\s*/i, '').trim();

// Pure grid: rows = days, columns = periods, with the lunch break after the 3rd period.
const labelOf = (s, abbrById) => {
  const sub = s.subject;
  const abbr = sub && (sub.shortName || abbrById[sub._id]);
  if (!abbr || !['theory', 'lab', 'elective', 'project'].includes(s.kind)) return s.title;
  const t = String(s.title || '').trim().toLowerCase();
  const name = String(sub.name || '').trim().toLowerCase();
  const full = s.kind === 'lab' && !/\blab\b/i.test(abbr) ? `${abbr} LAB` : abbr;
  return t === name || t === `${name} lab` || t === full.toLowerCase() ? full : s.title;
};

// first letters of the title words, ignoring LAB: 'Employability Lab' -> 'E'
const initialsOfTitle = (t) => String(t || '').split(/\s+/).filter((w) => w && !/^lab$/i.test(w)).map((w) => w[0]).join('').toUpperCase();

function Grid({ meta, slots, onCellClick, showClass, abbrById = {} }) {
  const cell = (d, p) => slots.filter((s) => s.day === d && s.period === p);
  const cols = [];
  meta.periods.forEach((per) => {
    cols.push(per);
    if (per.n === meta.lunchAfterPeriod) cols.push({ lunch: true });
  });
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs min-w-[900px]">
        <thead>
          <tr>
            <th className="border p-2 bg-muted w-16">Day</th>
            {cols.map((c, i) =>
              c.lunch ? (
                <th key={'l' + i} className="border p-1 bg-muted w-8" />
              ) : (
                <th key={c.n} className="border p-2 bg-muted">
                  <div>Period {c.n}</div>
                  <div className="font-normal text-muted-foreground">{c.label}</div>
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody>
          {meta.days.map((day, d) => (
            <tr key={day}>
              <td className="border p-2 font-semibold bg-muted text-center">{day}</td>
              {cols.map((c, i) =>
                c.lunch ? (
                  d === 0 ? (
                    <td key={'l' + i} rowSpan={meta.days.length} className="border bg-muted text-center align-middle">
                      <span style={{ writingMode: 'vertical-rl' }} className="tracking-widest text-muted-foreground">
                        LUNCH
                      </span>
                    </td>
                  ) : null
                ) : (
                  <td
                    key={c.n}
                    onClick={() => onCellClick && onCellClick(d, c.n, cell(d, c.n))}
                    className={`border p-1 align-top h-20 ${onCellClick ? 'cursor-pointer hover:bg-accent/40' : ''}`}
                  >
                    {cell(d, c.n).map((s) => (
                      <div key={s._id} className={`rounded border px-1.5 py-1 mb-1 ${KIND_COLOR[s.kind] || ''}`}>
                        <div className="font-semibold leading-tight">
                          {labelOf(s, abbrById)}
                          {s.batch ? ` (${s.batch})` : ''}
                        </div>
                        {(s.serviceDept || s.serviceSem || s.serviceSection) && <div className="text-muted-foreground">{[s.serviceDept, s.serviceSem && `Sem ${s.serviceSem}`, s.serviceSection && `Sec ${s.serviceSection}`].filter(Boolean).join(' · ')}</div>}
                        {showClass && s.semKey && (
                          <div className="text-muted-foreground">
                            {s.semKey} {s.section}
                          </div>
                        )}
                        <div className="text-muted-foreground">{(s.faculty || []).map((f) => initialsOf(f.fullName)).join(', ')}</div>
                        {s.room && <div className="text-muted-foreground">{s.room}</div>}
                      </div>
                    ))}
                  </td>
                )
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Academic years around the one being shown, e.g. 2025-2026, 2026-2027, 2027-2028.
const yearOptions = (current) => {
  const start = Number(String(current).slice(0, 4)) || new Date().getFullYear();
  return [start - 3, start - 2, start - 1, start, start + 1, start + 2].map((y) => `${y}-${y + 1}`);
};

export default function TimetablePage() {
  const { user, can } = useAuth();
  const isAdmin = can('timetable'); // admin, or a teacher who was given the Timetable area
  // Office staff with download-only access see every timetable (a lab operator only the assigned labs) but change nothing
  const full = isAdmin || can('timetableView');
  const classLab = !full && can('timetableClassLab'); // website in-charge: all class and lab timetables + their own
  const labOnly = !isAdmin && user?.role === 'staff' && (user?.labs || []).length > 0;

  const [meta, setMeta] = useState(null);
  const [slots, setSlots] = useState([]);
  const [faculty, setFaculty] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [view, setView] = useState(labOnly ? 'room' : full || classLab ? 'class' : 'faculty'); // class | faculty | room (teachers start on their own)
  const [semKey, setSemKey] = useState('');
  const [section, setSection] = useState('');
  const [facultyId, setFacultyId] = useState('');
  const [dept, setDept] = useState('all'); // service department for the department-wise individual timetables
  const serviceDepts = [...new Set(faculty.filter((f) => f.group === 'other').map((f) => String(f.department || '').trim() || 'Department not set'))].sort();
  const [room, setRoom] = useState('');
  const [freeFor, setFreeFor] = useState(null); // { day, period } of the faculty member's own period clicked for 'who is free'
  const [withSign, setWithSign] = useState(() => {
    try { return localStorage.getItem('tt-with-sign') !== '0'; } catch { return true; }
  }); // tick = signatures in the downloaded class timetable
  const [dialog, setDialog] = useState(null); // { day, period, existing[] }
  const [availability, setAvailability] = useState(null);

  const [sel, setSelRaw] = useState(() => {
    try { return JSON.parse(localStorage.getItem('tt-term')) || { academicYear: '', semType: '' }; } catch { return { academicYear: '', semType: '' }; }
  }); // empty = server picks the term last worked on
  const setSel = (v) => setSelRaw((cur) => {
    const n = typeof v === 'function' ? v(cur) : v;
    try { if (n.academicYear) localStorage.setItem('tt-term', JSON.stringify(n)); } catch { /* ignore */ }
    return n;
  });
  const params = useMemo(() => (sel.academicYear ? sel : {}), [sel]);

  const load = useCallback(async () => {
    if (!params.academicYear) {
      const m0 = await api.get('/timetable/meta');
      setSel({ academicYear: m0.data.data.academicYear, semType: m0.data.data.semType });
      return; // reloads with that term
    }
    const [m, s] = await Promise.all([api.get('/timetable/meta', { params }), api.get('/timetable/slots', { params })]);
    setMeta(m.data.data);
    setSlots(s.data.data.map((x) => ({ ...x, faculty: x.faculty || [] })));
    setSel((cur) => (cur.academicYear ? cur : { academicYear: m.data.data.academicYear, semType: m.data.data.semType }));
  }, [params]);

  useEffect(() => {
    load().catch(() => toast.error('Could not load timetable'));
  }, [load]);

  const refreshFaculty = useCallback(
    () => api.get('/timetable/faculty').then((r) => setFaculty(r.data.data)).catch(() => {}),
    []
  );

  useEffect(() => {
    refreshFaculty();
    api.get('/timetable/subjects').then((r) => setSubjects(r.data.data || [])).catch(() => {});
  }, [refreshFaculty]);

  useEffect(() => {
    if (!meta) return;
    const known = meta.classes.find((c) => c.semKey === semKey);
    if (!known) {
      if (meta.classes[0]) {
        setSemKey(meta.classes[0].semKey);
        setSection(meta.classes[0].sections[0]);
      }
    } else if (!known.sections.includes(section)) {
      setSection(known.sections[0]);
    }
    if (!room) setRoom(meta.labRooms[0]);
  }, [meta, semKey, section, room]);

  useEffect(() => {
    if (user && !facultyId) setFacultyId(user._id || user.id || '');
  }, [user, facultyId]);

  // The logged-in admin is usually not a teaching faculty. The picker then showed the first name while the grid
  // and downloads used the admin's own (empty) timetable, so select a real faculty from the list instead.
  useEffect(() => {
    if (full && faculty.length && !faculty.some((f) => f._id === facultyId)) setFacultyId(faculty[0]._id);
  }, [full, faculty, facultyId]);

  useEffect(() => {
    if (view === 'faculty' && facultyId) {
      api.get(`/timetable/faculty/${facultyId}/availability`, { params }).then((r) => setAvailability(r.data.data)).catch(() => {});
    }
  }, [view, facultyId, slots, params]);

  const visible = useMemo(() => {
    if (view === 'class') {
      return slots.filter((s) => s.semKey === semKey && (s.section === section || s.section === 'ALL'));
    }
    if (view === 'faculty') return slots.filter((s) => s.faculty.some((f) => f._id === facultyId));
    return slots.filter((s) => s.room === room);
  }, [slots, view, semKey, section, facultyId, room]);

  if (!meta) {
    return (
      <DashboardLayout>
        <p className="text-muted-foreground">Loading timetable...</p>
      </DashboardLayout>
    );
  }

  const sections = meta.classes.find((c) => c.semKey === semKey)?.sections || [];

  const downloadOccupancy = async (type) => {
    try {
      const res = await api.get('/timetable/occupancy/export', { params: { ...params, type }, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = /filename="([^"]+)"/i.exec(res.headers['content-disposition'] || '')?.[1] || 'occupancy.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed');
    }
  };

  const downloadMailPack = async () => {
    try {
      const q = { ...params };
      if (!withSign) q.sign = 0;
      const res = await api.get('/timetable/export/mail-pack', { params: q, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      const star = /filename\*=UTF-8''([^;]+)/i.exec(res.headers['content-disposition'] || '');
      a.download = star ? decodeURIComponent(star[1]) : 'IT Timetables.zip';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed');
    }
  };

  const download = async (all, format = 'xlsx', group, extra = {}) => {
    const q = { type: view, format, ...params, ...extra };
    if (all) q.all = 1;
    if ((view === 'class' || view === 'room') && !withSign) q.sign = 0;
    if (group) q.group = group;
    else if (view === 'class') Object.assign(q, { semKey, section });
    if (extra.semAll) delete q.all;
    else if (view === 'faculty') q.id = facultyId;
    else q.room = room;
    try {
      const res = await api.get('/timetable/export', { params: q, responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      // the server names the file (e.g. "IV Sem IT-1 Class Time Table")
      const cd = res.headers['content-disposition'] || '';
      const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
      const plain = /filename="([^"]+)"/i.exec(cd);
      a.download = star ? decodeURIComponent(star[1]) : plain ? plain[1] : `${view}-timetable.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Download failed');
    }
  };

  const reportMail = (m) => {
    if (!m) return;
    if (m.sent) toast.success(`${m.sent} faculty mailed about the change`);
    if (m.failed?.length) toast.error(`Could not mail: ${m.failed.join(', ')}${m.reason ? '. ' + m.reason : ''}`, { duration: 20000 });
  };

  const removeBlock = async (blockId) => {
    if (!window.confirm('Remove this whole block (all its periods)?')) return;
    const notify = window.confirm('Also mail the affected faculty about this removal?\n\nOK = mail them now\nCancel = remove without a mail (you can still notify later from Mail timetables)');
    const r = await api.delete(`/timetable/block/${blockId}`, { params: notify ? { notify: 1 } : {} });
    reportMail(r.data.mailed);
    setDialog(null);
    load();
  };

  return (
    <DashboardLayout>
      <div className="space-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold">Timetable</h1>
            <select className={selectCls + ' w-36'} value={sel.academicYear} onChange={(e) => setSel({ ...sel, academicYear: e.target.value })}>
              {yearOptions(meta.academicYear).map((y) => <option key={y}>{y}</option>)}
            </select>
            <select className={selectCls + ' w-36'} value={sel.semType} onChange={(e) => setSel({ ...sel, semType: e.target.value })}>
              <option value="Odd">Odd semester</option>
              <option value="Even">Even semester</option>
            </select>
            <label className="flex items-center gap-1.5 text-sm" title="First year is taught by the Humanities department; its class timetable is hidden unless you tick this">
              <input type="checkbox" checked={sel.firstYear === '1'} onChange={(e) => setSel({ ...sel, firstYear: e.target.checked ? '1' : '' })} /> Include first year
            </label>
          </div>
          <p className="text-muted-foreground text-sm">
            {isAdmin
              ? 'Click a period to allot it. Anything already allotted shows up in the faculty and lab-room views automatically.'
              : classLab
              ? 'View and download every class and lab timetable, and your own timetable.'
              : full
              ? (labOnly ? 'Your labs: view and download the lab timetables.' : 'View and download any class, individual or lab timetable.')
              : 'Your timetable, and the classes you teach, take labs for, or are in-charge or mentor of (view only).'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 items-end">
          {(labOnly ? ['room'] : full ? ['class', 'faculty', 'room'] : classLab ? ['class', 'room', 'faculty'] : meta.classes.length ? ['faculty', 'class'] : ['faculty']).map((v) => (
            <Button key={v} variant={view === v ? 'default' : 'outline'} onClick={() => setView(v)}>
              {v === 'class' ? (full || classLab ? 'Class timetable' : 'My classes') : v === 'faculty' ? (full ? 'Individual timetable' : 'My timetable') : 'Lab room timetable'}
            </Button>
          ))}

          {view === 'class' && (
            <>
              <select className={selectCls + ' w-40'} value={semKey} onChange={(e) => { setSemKey(e.target.value); setSection(meta.classes.find((c) => c.semKey === e.target.value).sections[0]); }}>
                {meta.classes.map((c) => <option key={c.semKey}>{c.semKey}</option>)}
              </select>
              <select className={selectCls + ' w-32'} value={section} onChange={(e) => setSection(e.target.value)}>
                {sections.map((s) => <option key={s}>{s}</option>)}
              </select>
            </>
          )}
          {view === 'faculty' && full && (
            <select className={selectCls + ' w-72'} value={facultyId} onChange={(e) => setFacultyId(e.target.value)}>
              {faculty.map((f) => <option key={f._id} value={f._id}>{f.fullName}{f.department ? ` (${f.department})` : ''}</option>)}
            </select>
          )}
          {view === 'room' && (
            <select className={selectCls + ' w-60'} value={room} onChange={(e) => setRoom(e.target.value)}>
              {meta.labRooms.map((r) => <option key={r}>{r}</option>)}
            </select>
          )}
        </div>

        <div className="flex gap-2 flex-wrap items-center">
          {(view === 'class' || view === 'room') && (
            <label className="flex items-center gap-1.5 text-sm border rounded-md px-2.5 py-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={withSign}
                onChange={(e) => {
                  setWithSign(e.target.checked);
                  try { localStorage.setItem('tt-with-sign', e.target.checked ? '1' : '0'); } catch { /* ignore */ }
                }}
              />
              Include signatures in download
            </label>
          )}
          {(full || classLab) && view !== 'faculty' && (
            <>
              <Button variant="outline" size="sm" onClick={() => downloadOccupancy('both')} title="Class room and lab room occupancy day by day, in the layout of the shared Classroom Master sheet">
                <Download className="w-4 h-4 mr-1" /> Class + Lab occupancy (Excel)
              </Button>
              <Button variant="outline" size="sm" onClick={() => downloadOccupancy('class')}>Class occupancy</Button>
              <Button variant="outline" size="sm" onClick={() => downloadOccupancy('lab')}>Lab occupancy</Button>
              <Button variant="outline" size="sm" asChild><Link to="/classroom-notice">Class room notice for students</Link></Button>
            </>
          )}
          {(full || classLab) && view !== 'workload' && (
            <Button variant="outline" size="sm" onClick={downloadMailPack} title="One ZIP with 3 PDFs to attach in the mail to faculty: all class timetables, all individual timetables, all lab timetables">
              <Download className="w-4 h-4 mr-1" /> Mail pack (ZIP of 3 PDFs)
            </Button>
          )}
          {view !== 'workload' && (
            <>
          <Button variant="outline" size="sm" onClick={() => download(false)}>
            <Download className="w-4 h-4 mr-1" /> This one (Excel)
          </Button>
          <Button variant="outline" size="sm" onClick={() => download(false, 'pdf')}>
            <Download className="w-4 h-4 mr-1" /> This one (PDF)
          </Button>
          {!full && !(classLab && view !== 'faculty') ? null : view === 'faculty' ? (
            <>
              <Button variant="outline" size="sm" onClick={() => download(true, 'xlsx', 'it')}>
                <Download className="w-4 h-4 mr-1" /> All IT faculty (Excel)
              </Button>
              <Button variant="outline" size="sm" onClick={() => download(true, 'pdf', 'it')}>
                <Download className="w-4 h-4 mr-1" /> All IT faculty (PDF)
              </Button>
              <select className={selectCls + ' w-56'} value={dept} onChange={(e) => setDept(e.target.value)} title="Service department">
                <option value="all">All service departments (dept-wise)</option>
                {serviceDepts.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <Button variant="outline" size="sm" onClick={() => download(true, 'xlsx', 'other', { dept })}>
                <Download className="w-4 h-4 mr-1" /> Service dept faculty (Excel)
              </Button>
              <Button variant="outline" size="sm" onClick={() => download(true, 'pdf', 'other', { dept })}>
                <Download className="w-4 h-4 mr-1" /> Service dept faculty (PDF)
              </Button>
            </>
          ) : (
            <>
              {view === 'room' && (
                <>
                  <Button variant="outline" size="sm" onClick={() => download(true, 'docx')}>
                    <Download className="w-4 h-4 mr-1" /> All labs in one Word file
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => download(false, 'docx')}>
                    <Download className="w-4 h-4 mr-1" /> This lab (Word)
                  </Button>
                </>
              )}
              {view === 'class' ? (
                <>
                  {[['xlsx', 'Excel'], ['pdf', 'PDF']].map(([f, label]) => (
                    <Button key={`sem${f}`} variant="outline" size="sm" onClick={() => download(false, f, undefined, { semAll: 1, semKey })}>
                      <Download className="w-4 h-4 mr-1" /> {semKey} sem, all sections ({label})
                    </Button>
                  ))}
                  {[['xlsx', 'Excel'], ['pdf', 'PDF']].map(([f, label]) => (
                    <Button key={`be${f}`} variant="outline" size="sm" onClick={() => download(true, f, undefined, { program: 'be' })}>
                      <Download className="w-4 h-4 mr-1" /> All BE ({label})
                    </Button>
                  ))}
                  {meta.classes.some((c) => c.semKey.startsWith('M.Tech')) && [['xlsx', 'Excel'], ['pdf', 'PDF']].map(([f, label]) => (
                    <Button key={`mt${f}`} variant="outline" size="sm" onClick={() => download(true, f, undefined, { program: 'mtech' })}>
                      <Download className="w-4 h-4 mr-1" /> All M.Tech ({label})
                    </Button>
                  ))}
                </>
              ) : (
                <>
                  <Button variant="outline" size="sm" onClick={() => download(true)}>
                    <Download className="w-4 h-4 mr-1" /> All lab rooms (Excel)
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => download(true, 'pdf')}>
                    <Download className="w-4 h-4 mr-1" /> All lab rooms (PDF)
                  </Button>
                </>
              )}
            </>
          )}
            </>
          )}
        </div>

        {isAdmin && view !== 'workload' && (
          <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              <b>Already have this timetable in Excel?</b> Download the template, paste your periods into it and upload it. Every row is checked for clashes before anything is saved.
            </p>
            <Button
              size="sm"
              onClick={() => {
                const el = document.getElementById('timetable-import');
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                el?.classList.add('ring-2', 'ring-primary');
                setTimeout(() => el?.classList.remove('ring-2', 'ring-primary'), 2500);
              }}
            >
              <Upload className="w-4 h-4 mr-1" /> Import from Excel
            </Button>
          </div>
        )}

        {view !== 'workload' && (
        <Card>
          <CardContent className="pt-4">
            <Grid
              meta={meta}
              slots={visible}
              abbrById={Object.fromEntries(subjects.map((x) => [x._id, x.shortName || x.abbr]))}
              showClass={view !== 'class'}
              onCellClick={isAdmin ? (day, period, existing) => setDialog({ day, period, existing }) : view === 'faculty' && !labOnly && !full ? (day, period, existing) => existing.some((x) => (x.faculty || []).some((f) => f._id === facultyId)) && setFreeFor({ day, period }) : null}
            />
          </CardContent>
        </Card>
        )}

        {view === 'faculty' && availability && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Load per day</CardTitle>
              <CardDescription>Maximum {meta.maxPeriodsPerDay} periods a day.</CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2 flex-wrap">
              {meta.days.map((d, i) => (
                <Badge key={d} variant={availability.loadByDay[i] >= meta.maxPeriodsPerDay ? 'destructive' : 'secondary'}>
                  {d}: {availability.loadByDay[i]}
                </Badge>
              ))}
              <Badge variant="outline">Total: {availability.loadByDay.reduce((a, b) => a + b, 0)}</Badge>
            </CardContent>
          </Card>
        )}
      </div>

      {freeFor && <FreeFacultyDialog meta={meta} params={params} facultyId={facultyId} day={freeFor.day} period={freeFor.period} onClose={() => setFreeFor(null)} />}
      {view === 'faculty' && availability?.workload && (
        <WorkloadCard key={`${facultyId}-${meta.academicYear}-${meta.semType}`} w={availability.workload} facultyId={facultyId} params={params} isAdmin={isAdmin} onSaved={() => api.get(`/timetable/faculty/${facultyId}/availability`, { params }).then((r) => setAvailability(r.data.data))} />
      )}
      {isAdmin && view === 'faculty' && <FacultyOrderCard faculty={faculty} onSaved={refreshFaculty} />}
      {isAdmin && view !== 'workload' && <SignatureCard key={`sig-${meta.academicYear}-${meta.semType}`} meta={meta} params={params} />}
      {isAdmin && view !== 'workload' && <ImportCard meta={meta} params={params} onDone={load} />}
      {isAdmin && view !== 'workload' && <SchemeCard onDone={load} />}
      {isAdmin && view === 'room' && room && <LabDetailsCard key={`lab-${room}-${meta.academicYear}-${meta.semType}`} meta={meta} params={params} room={room} />}
      {isAdmin && view === 'class' && <SettingsCard key={`${meta.academicYear}-${meta.semType}`} meta={meta} params={params} semKey={semKey} section={section} />}

      {dialog && (
        <PlaceDialog
          meta={meta}
          scopeParams={params}
          dialog={dialog}
          faculty={faculty}
          subjects={subjects}
          defaults={{ semKey, section, room: view === 'room' ? room : '', facultyId: view === 'faculty' ? facultyId : '' }}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); load(); }}
          onRemove={removeBlock}
          onFacultyAdded={refreshFaculty}
          allSlots={slots}
        />
      )}
    </DashboardLayout>
  );
}

// Workload printed at the bottom of the individual timetable. Theory, practical and mentoring come from the
// timetable; project hours and admin / other load are typed here (blank project hours = counted from the grid).
function WorkloadCard({ w, facultyId, params, isAdmin, onSaved }) {
  const [projects, setProjects] = useState(w.manualProjects ?? '');
  const [others, setOthers] = useState(w.others || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api.put('/timetable/settings', { ...params, workloadEntry: { faculty: facultyId, projects, others } });
      toast.success('Workload saved');
      await onSaved();
    } finally {
      setBusy(false);
    }
  };
  const cell = (label, v) => (
    <div className="border rounded px-3 py-1 text-center"><div className="text-xs text-muted-foreground">{label}</div><div className="font-semibold">{v}</div></div>
  );
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="text-base">Work load (printed in the individual timetable)</CardTitle>
        <CardDescription>Theory, practical and mentoring hours are counted from the timetable. Add a Mentoring hour from the class timetable (Type = Mentoring hour, tick the mentor).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-2 flex-wrap">
          {cell('Theory', w.theory)}{cell('Practical', w.practical)}{cell('Projects', w.projects)}{cell('Mentor', w.mentor)}{cell('Others', w.others)}{cell('Total', w.total)}
        </div>
        {isAdmin && (
          <div className="flex gap-3 items-end flex-wrap">
            <div><Label>Project hours (blank = from grid)</Label><Input type="number" min="0" className="w-40" value={projects} onChange={(e) => setProjects(e.target.value)} /></div>
            <div><Label>Admin / other load</Label><Input type="number" min="0" className="w-40" value={others} onChange={(e) => setOthers(e.target.value)} /></div>
            <Button size="sm" onClick={save} disabled={busy}>Save</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PlaceDialog({ meta, scopeParams, dialog, faculty, subjects, defaults, onClose, onSaved, onRemove, onFacultyAdded, allSlots }) {
  const [editing, setEditing] = useState(null); // { blockId, day, start } while an existing allotment is being changed
  // The in-charge decides per edit whether the affected faculty are mailed; the last choice is remembered
  const [notify, setNotify] = useState(() => { try { return localStorage.getItem('tt-notify') === '1'; } catch { return false; } });
  const pickNotify = (v) => { setNotify(v); try { localStorage.setItem('tt-notify', v ? '1' : '0'); } catch { /* ignore */ } };
  const [ext, setExt] = useState(null); // { fullName, department, phone } while the add-faculty form is open
  const [kind, setKind] = useState('theory');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [group, setGroup] = useState(''); // elective group shown in the class grid (PE-I, OE-2 ...)
  const [scheme, setScheme] = useState({ courses: [] }); // scheme courses of the chosen class (exact code and name)
  const [facultyIds, setFacultyIds] = useState(defaults.facultyId ? [defaults.facultyId] : []);
  const [semKey, setSemKey] = useState(defaults.semKey);
  const [section, setSection] = useState(defaults.section);
  const [batch, setBatch] = useState('');
  const [serviceSem, setServiceSem] = useState('');
  const [serviceDept, setServiceDept] = useState('');
  const [serviceSection, setServiceSection] = useState('');
  const [short, setShort] = useState(''); // short form of a 2-batch lab, e.g. EMP -> EMP1, EMP2
  const [room, setRoom] = useState(defaults.room);
  const [count, setCount] = useState(1);
  const [problems, setProblems] = useState(null); // { errors, warnings, needsConfirm }
  const [busy, setBusy] = useState(false);

  const sections = ['ALL', ...(meta.classes.find((c) => c.semKey === semKey)?.sections || [])];
  const needsClass = ['theory', 'lab', 'project', 'elective', 'activity', 'mentoring'].includes(kind);
  const isBlock = kind === 'external' || kind === 'blocked';

  // Faculty already allotted to each subject in the EduPrefs allocation (suggestions only; any faculty can still be ticked)
  const [allotted, setAllotted] = useState({});
  const [auto, setAuto] = useState([]); // faculty ticked automatically for the chosen subject
  useEffect(() => {
    api.get('/timetable/subject-faculty', { params: scopeParams }).then((r) => setAllotted(r.data.data || {})).catch(() => {});
  }, [scopeParams]);
  const suggested = allotted[subject] || [];
  useEffect(() => {
    if (!['theory', 'lab', 'project', 'elective'].includes(kind) || !semKey) return;
    api.get('/timetable/scheme', { params: { semKey } }).then((r) => setScheme(r.data.data || { courses: [] })).catch(() => setScheme({ courses: [] }));
  }, [semKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const courseTypes = { theory: ['core'], elective: ['pe', 'oe'], lab: ['lab', 'project'], project: ['project', 'lab'] }[kind] || [];
  const groupNames = Object.keys(scheme.groups || {});
  const courseChoices = scheme.courses.filter((c) => courseTypes.includes(c.type) && (kind !== 'elective' || !group || c.group === group));
  const useScheme = scheme.courses.length > 0 && courseTypes.length > 0;
  const pickCourse = (code) => {
    setCourseCode(code);
    const c = scheme.courses.find((x) => x.code === code);
    if (c?.group && (kind === 'elective' || kind === 'lab')) setGroup(c.group);
    if (!c) { setTitle(''); setSubject(''); return; }
    setTitle(c.shortName || c.abbr);
    setSubject(c.subjectId || '');
    const next = c.subjectId && (allotted[c.subjectId] || []).length === 1 ? allotted[c.subjectId] : [];
    setFacultyIds((cur) => [...cur.filter((x) => !auto.includes(x)), ...next.filter((x) => !cur.includes(x))]);
    setAuto(next);
  };

  // One EduPrefs subject can be theory + lab: the type chosen above decides which part is being allotted.
  const labelFor = (s, k) => { const a = s.shortName || s.abbr || s.name; return k === 'lab' && !/\blab\b/i.test(a) ? `${a} LAB` : a; };
  const hasTheory = (s) => !(s.theoryHours > 0) ? !(s.labHours > 0) : true;
  const hasLab = (s) => !(s.labHours > 0) ? !(s.theoryHours > 0) : true;
  const chosen = subjects.find((x) => x._id === subject);
  const semNo = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 }[semKey];
  const peForSem = subjects.filter((s) => s.professionalElective && (!semNo || !s.semesterNumber || s.semesterNumber === semNo));
  const subjectChoices =
    kind === 'elective'
      ? peForSem.length ? peForSem : subjects // professional electives of this semester first; everything if none are marked
      : subjects.filter((s) => (!semNo || !s.semesterNumber || s.semesterNumber === semNo) && (kind === 'lab' ? hasLab(s) : kind === 'theory' ? hasTheory(s) : true));

  const changeKind = (k) => {
    setKind(k);
    // An elective slot is the same for every section; the subjects differ, so default to all sections.
    if (k === 'elective') setSection('ALL');
    else if (kind === 'elective') setSection(defaults.section);
    if (['theory', 'lab'].includes(k) && ['theory', 'lab'].includes(kind) && chosen) {
      setTitle(labelFor(chosen, k)); // same subject, other part
    } else {
      setTitle('');
      setSubject('');
      setCourseCode('');
    }
    if (k !== 'elective' && k !== 'lab') setGroup('');
  };

  const pickSubject = (id) => {
    setSubject(id);
    const s = subjects.find((x) => x._id === id);
    if (s) setTitle(labelFor(s, kind));
    // One faculty allotted: tick them. Several (sections): leave the choice to the coordinator.
    const next = (allotted[id] || []).length === 1 ? allotted[id] : [];
    setFacultyIds((cur) => [...cur.filter((x) => !auto.includes(x)), ...next.filter((x) => !cur.includes(x))]);
    setAuto(next);
  };

  const submit = async (force = false) => {
    if (kind === 'external' && (!serviceDept.trim() || !serviceSem)) return toast.error('Choose the department and the semester you are teaching');
    setBusy(true);
    setProblems(null);
    try {
      const res = await api.post('/timetable/place', {
        notify,
        ...scopeParams,
        day: editing ? editing.day : dialog.day,
        startPeriod: editing ? editing.start : dialog.period,
        replaceBlockId: editing?.blockId,
        count,
        kind,
        title,
        subject: subject || undefined,
        courseCode: courseCode || undefined,
        group: kind === 'elective' || kind === 'lab' ? group || undefined : undefined,
        faculty: facultyIds,
        semKey: needsClass ? semKey : undefined,
        section: needsClass ? section : undefined,
        serviceSem: kind === 'external' ? serviceSem : undefined,
        serviceDept: kind === 'external' ? serviceDept : undefined,
        serviceSection: kind === 'external' ? serviceSection : undefined,
        batch: batch.startsWith('#') ? `${(short || initialsOfTitle(title)).toUpperCase()}${batch.slice(1)}` : batch || undefined,
        room: room || undefined,
        force,
      });
      toast.success(editing ? 'Changes saved' : 'Allotted');
      const m = res.data.mailed;
      if (m?.sent) toast.success(`${m.sent} faculty mailed about the change`);
      if (m?.failed?.length) toast.error(`Could not mail: ${m.failed.join(', ')}${m.reason ? '. ' + m.reason : ''}`, { duration: 20000 });
      onSaved();
    } catch (err) {
      const d = err.response?.data;
      if (d && (d.blocked || d.needsConfirm)) setProblems(d);
    } finally {
      setBusy(false);
    }
  };

  // Load an existing allotment into the form; saving replaces the whole block (so periods and label can change).
  const editBlock = (s) => {
    const blk = allSlots.filter((x) => x.blockId === s.blockId);
    setEditing({ blockId: s.blockId, day: s.day, start: Math.min(...blk.map((x) => x.period)) });
    setKind(s.kind);
    setTitle(s.title);
    setSubject(s.subject?._id || '');
    setCourseCode(s.courseCode || '');
    setGroup(s.group || '');
    setFacultyIds((s.faculty || []).map((f) => f._id || f));
    setSemKey(s.semKey || defaults.semKey);
    setSection(s.section || defaults.section);
    setServiceSem(s.serviceSem || '');
    setServiceDept(s.serviceDept || '');
    setServiceSection(s.serviceSection || '');
    {
      const m = String(s.batch || '').match(/^(.+?)([12])$/);
      if (m && !/^B\d$/.test(s.batch)) { setBatch(`#${m[2]}`); setShort(m[1]); } else { setBatch(s.batch || ''); setShort(''); }
    }
    setRoom(s.room || '');
    setCount(blk.length);
    setAuto([]);
    setProblems(null);
  };

  const addExternal = async () => {
    try {
      const r = await api.post('/timetable/external-faculty', ext);
      await onFacultyAdded();
      setFacultyIds((cur) => (cur.includes(r.data.data._id) ? cur : [...cur, r.data.data._id]));
      toast.success(r.data.updated ? 'Email / phone updated - ticked' : r.data.existed ? 'Already in the list - ticked' : 'Faculty added and ticked');
      setExt(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add faculty');
    }
  };

  const toggleFaculty = (id) =>
    setFacultyIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center overflow-y-auto p-4" onClick={onClose}>
      <div className="bg-background rounded-lg shadow-xl w-full max-w-xl mt-10 p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {editing ? `Edit: ${meta.days[editing.day]} from period ${editing.start}` : `Allot: ${meta.days[dialog.day]} period ${dialog.period}`}
          </h2>
          <Button size="icon" variant="ghost" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>

        {dialog.existing.length > 0 && (
          <div className="text-sm space-y-1 rounded border p-2 bg-muted/40">
            <div className="font-medium">Already in this slot</div>
            {dialog.existing.map((s) => (
              <div key={s._id} className="flex items-center justify-between">
                <span>{s.title}{s.batch ? ` (${s.batch})` : ''} {s.semKey} {s.section}{s.serviceDept ? ` ${s.serviceDept}` : ''}{s.serviceSem ? ` Sem ${s.serviceSem}` : ''}{s.serviceSection ? ` Sec ${s.serviceSection}` : ''}{(s.faculty || []).length ? ` - ${(s.faculty || []).map((f) => f.fullName).join(', ')}` : ''}</span>
                <span className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => editBlock(s)}>
                  <Pencil className="w-4 h-4 mr-1" /> Edit
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onRemove(s.blockId)}>
                  <Trash2 className="w-4 h-4 mr-1" /> Remove block
                </Button>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          {editing && (
          <div className="rounded border border-amber-300 bg-amber-50 p-2 text-sm flex items-center justify-between">
            <span>Editing "{title}". Change the number of periods, label, faculty or anything else below, then press Save changes.</span>
            <Button size="sm" variant="ghost" onClick={() => { setEditing(null); setProblems(null); }}>Cancel edit</Button>
          </div>
        )}

        <div className="col-span-2">
            <Label>Type</Label>
            <select className={selectCls} value={kind} onChange={(e) => changeKind(e.target.value)}>
              {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            {kind === 'elective' && (
              <p className="text-xs text-muted-foreground mt-1">
                Use this for professional / open electives. Allot each elective subject in the same period one by one, each with its own faculty and room.
                Section ALL puts it in every section's timetable.
              </p>
            )}
          </div>

          {needsClass && (
            <>
              <div>
                <Label>Semester</Label>
                <select className={selectCls} value={semKey} onChange={(e) => { setSemKey(e.target.value); setSection(meta.classes.find((c) => c.semKey === e.target.value).sections[0]); }}>
                  {meta.classes.map((c) => <option key={c.semKey}>{c.semKey}</option>)}
                </select>
              </div>
              <div>
                <Label>Section</Label>
                <select className={selectCls} value={section} onChange={(e) => setSection(e.target.value)}>
                  {sections.map((s) => <option key={s}>{s}</option>)}
                </select>
              </div>
            </>
          )}

          {kind === 'external' && (
            <>
              <div>
                <Label>Department served</Label>
                <Input list="tt-service-depts" value={serviceDept} onChange={(e) => setServiceDept(e.target.value)} placeholder="EEE, Biotechnology, Civil ..." />
                <datalist id="tt-service-depts">{DEPARTMENT_OPTIONS.map((d) => <option key={d} value={d} />)}</datalist>
              </div>
              <div>
                <Label>Semester</Label>
                <select className={selectCls} value={serviceSem} onChange={(e) => setServiceSem(e.target.value)}>
                  <option value="">Select</option>
                  {['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <Label>Section</Label>
                <Input value={serviceSection} onChange={(e) => setServiceSection(e.target.value)} placeholder="e.g. EEE-1, BIO-2, A (leave empty if all sections)" />
              </div>
            </>
          )}

          {kind === 'elective' && (
            <div className="col-span-2">
              <Label>Elective group (shown in the class timetable grid)</Label>
              <Input list="tt-groups" value={group} onChange={(e) => setGroup(e.target.value)} placeholder="PE-I, PE-2, OE-3 ..." />
              <datalist id="tt-groups">{groupNames.map((g) => <option key={g} value={g} />)}</datalist>
              <p className="text-xs text-muted-foreground mt-1">The grid shows only this group name; the class table below lists every subject of the group with its faculty. Use the same group for all options in this period.</p>
            </div>
          )}

          {useScheme && (
            <div className="col-span-2">
              <Label>Course (as in the scheme{scheme.regulation ? `, ${scheme.regulation}` : ''})</Label>
              <select className={selectCls} value={courseCode} onChange={(e) => pickCourse(e.target.value)}>
                <option value="">-- choose --</option>
                {courseChoices.map((c) => (
                  <option key={c.code} value={c.code}>{c.code} - {c.name}{c.group ? ` (${c.group})` : ''}</option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground mt-1">Code and name are printed in the timetable exactly as in the scheme. Faculty already allotted in CBIT eSutra are suggested.</p>
            </div>
          )}

          {!useScheme && (kind === 'theory' || kind === 'lab' || kind === 'project' || kind === 'elective') && (
            <div className="col-span-2">
              <Label>Subject</Label>
              <select className={selectCls} value={subject} onChange={(e) => pickSubject(e.target.value)}>
                <option value="">-- choose --</option>
                {subjectChoices.map((s) => <option key={s._id} value={s._id}>{s.code} - {s.name}{kind === 'elective' && s.peGroupName ? ` (${s.peGroupName})` : ''}</option>)}
              </select>
              {chosen && (chosen.theoryHours > 0 || chosen.labHours > 0) && (
                <p className="text-xs text-muted-foreground mt-1">
                  Per week: theory {chosen.theoryHours || 0}h, lab {chosen.labHours || 0}h.
                  {chosen.theoryHours > 0 && chosen.labHours > 0 && ' This subject has both parts: change Type above to switch between Theory and Lab; it keeps the subject and faculty.'}
                </p>
              )}
            </div>
          )}

          <div className="col-span-2">
            <Label>{kind === 'activity' ? 'Activity' : kind === 'mentoring' ? 'Mentoring' : 'Label shown in the grid'}</Label>
            {kind === 'activity' || kind === 'mentoring' ? (
              <select className={selectCls} value={title} onChange={(e) => setTitle(e.target.value)}>
                <option value="">-- choose --</option>
                {(kind === 'mentoring' ? meta.mentoringTitles : meta.activityTitles).map((t) => <option key={t}>{t}</option>)}
              </select>
            ) : (
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isBlock ? 'e.g. First Year - PSPC' : 'e.g. DAA, JP LAB'} />
            )}
          </div>

          {(kind === 'lab' || kind === 'activity' || kind === 'theory' || kind === 'mentoring') && (
            <div>
              <Label>Batch (leave empty for whole class)</Label>
              <select className={selectCls} value={batch} onChange={(e) => setBatch(e.target.value)}>
                <option value="">Whole class</option>
                <optgroup label="3 batches">
                  {meta.batches.map((b) => <option key={b} value={b}>{b}</option>)}
                </optgroup>
                <optgroup label="2 batches">
                  <option value="#1">Batch 1 of 2</option>
                  <option value="#2">Batch 2 of 2</option>
                </optgroup>
              </select>
              {batch.startsWith('#') && (
                <div className="mt-2">
                  <Label>Short form for this lab</Label>
                  <Input value={short} onChange={(e) => setShort(e.target.value)} placeholder={initialsOfTitle(title) || 'e.g. EMP'} />
                  <p className="text-xs text-muted-foreground mt-1">
                    Shown as {(short || initialsOfTitle(title) || 'EMP').toUpperCase()}{batch.slice(1)} (the other batch is {(short || initialsOfTitle(title) || 'EMP').toUpperCase()}{batch === '#1' ? 2 : 1}).
                  </p>
                </div>
              )}
            </div>
          )}

          {['theory', 'elective', 'project'].includes(kind) && (
            <div>
              <Label>{kind === 'elective' ? 'Classroom for this subject' : 'Classroom'}</Label>
              <Input
                list="tt-classrooms"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder={kind === 'elective' ? 'e.g. L310' : meta.classRooms?.[`${semKey}|${section}`] ? `Class room ${meta.classRooms[`${semKey}|${section}`]}` : 'Class room'}
              />
              <datalist id="tt-classrooms">{[...new Set(Object.values(meta.classRooms || {}))].map((r) => <option key={r} value={r} />)}</datalist>
              <p className="text-xs text-muted-foreground mt-1">
                {kind === 'elective' ? 'Each elective option can have its own room.' : 'Leave empty to use the class room; type one only if this period is held elsewhere.'}
              </p>
            </div>
          )}

          {kind !== 'activity' && !['theory', 'elective', 'project'].includes(kind) && (
            <div>
              <Label>{kind === 'lab' ? 'Lab room' : 'Room (optional)'}</Label>
              <select className={selectCls} value={room} onChange={(e) => setRoom(e.target.value)}>
                <option value="">None</option>
                <optgroup label="Lab rooms">
                  {meta.labRooms.map((r) => <option key={r}>{r}</option>)}
                </optgroup>
                {/* a lab or project block can be held in a classroom when no lab is free (for example a class with no lessons that period) */}
                {[...new Set(Object.values(meta.classRooms || {}).filter((r) => r && !/tentative/i.test(r)))].length > 0 && (
                  <optgroup label="Class rooms">
                    {[...new Set(Object.values(meta.classRooms || {}).filter((r) => r && !/tentative/i.test(r)))].map((r) => <option key={r}>{r}</option>)}
                  </optgroup>
                )}
              </select>
            </div>
          )}

          <div>
            <Label>Number of periods{kind === 'lab' ? ' (this lab)' : ''}</Label>
            <Input type="number" min={1} max={6} value={count} onChange={(e) => setCount(Number(e.target.value))} />
          </div>
        </div>

        {kind !== 'activity' && (
          <div>
            <Label>Faculty {facultyIds.length > 0 && <span className="text-muted-foreground">({facultyIds.length} chosen)</span>}</Label>
            <div className="max-h-40 overflow-y-auto border rounded p-2 grid grid-cols-2 gap-1 text-sm">
              {[...faculty.filter((f) => suggested.includes(f._id)), ...faculty.filter((f) => !suggested.includes(f._id))].map((f) => (
                <label key={f._id} className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={facultyIds.includes(f._id)} onChange={() => toggleFaculty(f._id)} />
                  <span>{f.fullName}</span>
                  {suggested.includes(f._id) && <Badge variant="secondary" className="text-[10px]">allotted</Badge>}
                </label>
              ))}
            </div>
            {ext ? (
              <div className="mt-2 rounded border p-2 grid grid-cols-2 gap-2 items-end">
                <div><Label>Name</Label><Input value={ext.fullName} onChange={(e) => setExt({ ...ext, fullName: e.target.value })} placeholder="Dr. A. Kumar" /></div>
                <div><Label>Department</Label><Input value={ext.department} onChange={(e) => setExt({ ...ext, department: e.target.value })} placeholder="Mathematics" /></div>
                <div><Label>Email (printed in the timetable)</Label><Input type="email" value={ext.email || ''} onChange={(e) => setExt({ ...ext, email: e.target.value })} placeholder="name@college.edu" /></div>
                <div><Label>Phone (optional)</Label><Input value={ext.phone} onChange={(e) => setExt({ ...ext, phone: e.target.value })} /></div>
                <div className="col-span-2 flex gap-2">
                  <Button size="sm" onClick={addExternal} disabled={!ext.fullName.trim() || !ext.department.trim()}>Add and tick</Button>
                  <Button size="sm" variant="ghost" onClick={() => setExt(null)}>Cancel</Button>
                </div>
              </div>
            ) : (
              <Button size="sm" variant="outline" className="mt-2" onClick={() => setExt({ fullName: '', department: '', phone: '', email: '' })}>
                + Faculty not in the list (other department)
              </Button>
            )}
            {subject && (
              <p className="text-xs text-muted-foreground mt-1">
                {suggested.length
                  ? `Allotted to this subject in Allocate Subjects: ${faculty.filter((f) => suggested.includes(f._id)).map((f) => f.fullName).join(', ')}. They are listed first; tick anyone else (other department, first year) manually.`
                  : 'Nobody is allotted to this subject yet. Tick the faculty manually.'}
              </p>
            )}
          </div>
        )}

        {problems && (
          <div className={`rounded border p-3 text-sm space-y-1 ${problems.blocked ? 'border-red-300 bg-red-50' : 'border-amber-300 bg-amber-50'}`}>
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4" />
              {problems.blocked ? 'Cannot allot here' : 'Please confirm'}
            </div>
            {[...(problems.errors || []), ...(problems.warnings || [])].map((p, i) => <div key={i}>{p.message}</div>)}
          </div>
        )}

        <label className="flex items-center gap-2 text-sm mb-2">
          <input type="checkbox" checked={notify} onChange={(e) => pickNotify(e.target.checked)} />
          Mail the affected faculty about this change (asks them to check eSutra)
        </label>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          {problems?.needsConfirm ? (
            <Button disabled={busy} onClick={() => submit(true)}>{editing ? 'Save anyway' : 'Allot anyway'}</Button>
          ) : (
            <Button disabled={busy || !title} onClick={() => submit(false)}>{editing ? 'Save changes' : 'Allot'}</Button>
          )}
        </div>
      </div>
    </div>
  );
}

// Department-wide in-charges (printed under every class TT) and per-class details.
// Lab in-charge and programmer / operator printed under each lab timetable.
function LabDetailsCard({ meta, params, room }) {
  const [labs, setLabs] = useState(null);
  const [lab, setLab] = useState(null);
  useEffect(() => {
    api.get('/timetable/settings', { params }).then((r) => setLabs(r.data.data.labs || [])).catch(() => {});
  }, [params]);
  useEffect(() => {
    if (!labs) return;
    const l = labs.find((x) => x.room === room) || {};
    setLab({ room, incharge: { ...(l.incharge || {}) }, staff: { role: 'Lab Programmer', ...(l.staff || {}) } });
  }, [labs, room]);
  if (!lab) return null;
  const set = (who, k, v) => setLab({ ...lab, [who]: { ...lab[who], [k]: v } });
  const save = async () => {
    await api.put('/timetable/settings', { ...params, labEntry: lab });
    setLabs([...(labs || []).filter((x) => x.room !== room), lab]);
    toast.success('Lab details saved. They print under the lab timetable.');
  };
  const f = 'h-9 text-sm';
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="text-base">Lab details - {room}</CardTitle>
        <CardDescription>Printed under the lab timetable (Word, Excel and PDF).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {[['incharge', 'Lab In-charge'], ['staff', null]].map(([who, title]) => (
          <div key={who} className="grid grid-cols-4 gap-2 items-end">
            {who === 'staff' ? (
              <div><Label>Role</Label><Input className={f} value={lab.staff.role || ''} onChange={(e) => set('staff', 'role', e.target.value)} placeholder="Lab Programmer / Computer Operator" /></div>
            ) : (
              <div className="pb-2 text-sm font-medium">{title}</div>
            )}
            <div><Label>Name</Label><Input className={f} value={lab[who].name || ''} onChange={(e) => set(who, 'name', e.target.value)} /></div>
            <div><Label>Email</Label><Input className={f} value={lab[who].email || ''} onChange={(e) => set(who, 'email', e.target.value)} /></div>
            <div><Label>Phone</Label><Input className={f} value={lab[who].phone || ''} onChange={(e) => set(who, 'phone', e.target.value)} /></div>
          </div>
        ))}
        <Button size="sm" onClick={save}>Save lab details</Button>
      </CardContent>
    </Card>
  );
}

function SettingsCard({ meta, params, semKey, section }) {
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    api.get('/timetable/settings', { params }).then((r) => setSettings(r.data.data)).catch(() => {});
  }, [params]);
  if (!settings) return null;

  const cls = settings.classes.find((c) => c.semKey === semKey && c.section === section) || {
    semKey, section, room: '', classIncharge: {}, mentors: [],
  };
  const setCls = (patch) => {
    const next = { ...cls, ...patch };
    const rest = settings.classes.filter((c) => !(c.semKey === semKey && c.section === section));
    setSettings({ ...settings, classes: [...rest, next] });
  };
  const setCoord = (i, patch) =>
    setSettings({ ...settings, coordinators: settings.coordinators.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  const save = async () => {
    await api.put('/timetable/settings', { ...settings, academicYear: meta.academicYear, semType: meta.semType });
    toast.success('Saved. Applies to the Excel and PDF downloads.');
  };

  const field = 'h-9 text-sm';
  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="text-base">Details printed under the class timetable</CardTitle>
        <CardDescription>
          Department-wide in-charges appear on every class TT. Class in-charge, room and mentors are for {semKey} {section} only.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div><Label>W.E.F. date</Label><Input className={field} value={settings.wef} onChange={(e) => setSettings({ ...settings, wef: e.target.value })} placeholder="13/07/2026" /></div>
          <div><Label>Room no ({semKey} {section})</Label><Input className={field} value={cls.room || ''} onChange={(e) => setCls({ room: e.target.value })} /></div>
        </div>

        <div>
          <Label>Working days printed for {semKey} {section}</Label>
          <div className="flex gap-3 flex-wrap mt-1">
            {(meta.days || []).map((d) => {
              const on = !cls.days?.length || cls.days.includes(d);
              return (
                <label key={d} className="flex items-center gap-1 text-sm">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={(e) => {
                      const cur = cls.days?.length ? cls.days : meta.days;
                      const next = e.target.checked ? [...cur, d] : cur.filter((x) => x !== d);
                      setCls({ days: next.length === meta.days.length ? [] : meta.days.filter((x) => next.includes(x)) });
                    }}
                  />
                  {d}
                </label>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground mt-1">Untick the days this class has no classes (e.g. VIII sem: only 3 days). Those rows are left out of the printed Excel/PDF. A day that already has a period is always kept. Save settings after changing.</p>
        </div>

        <div>
          <Label>Class in-charge ({semKey} {section})</Label>
          <div className="grid grid-cols-3 gap-2">
            {['name', 'email', 'phone'].map((k) => (
              <Input key={k} className={field} placeholder={k} value={cls.classIncharge?.[k] || ''} onChange={(e) => setCls({ classIncharge: { ...cls.classIncharge, [k]: e.target.value } })} />
            ))}
          </div>
        </div>

        <div>
          <Label>Mentors ({semKey} {section})</Label>
          {(cls.mentors || []).map((m, i) => (
            <div key={i} className="grid grid-cols-4 gap-2 mt-1">
              {['label', 'name', 'email', 'phone'].map((k) => (
                <Input key={k} className={field} placeholder={k === 'label' ? 'B1: roll range' : k} value={m[k] || ''}
                  onChange={(e) => setCls({ mentors: cls.mentors.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} />
              ))}
            </div>
          ))}
          <Button size="sm" variant="outline" className="mt-2" onClick={() => setCls({ mentors: [...(cls.mentors || []), {}] })}>Add mentor row</Button>
        </div>

        <div>
          <Label>Department-wide in-charges (same on all classes)</Label>
          {settings.coordinators.map((c, i) => (
            <div key={i} className="grid grid-cols-4 gap-2 mt-1">
              {['role', 'name', 'email', 'phone'].map((k) => (
                <Input key={k} className={field} placeholder={k} value={c[k] || ''} onChange={(e) => setCoord(i, { [k]: e.target.value })} />
              ))}
            </div>
          ))}
        </div>

        <Button onClick={save}>Save details</Button>
      </CardContent>
    </Card>
  );
}

// Download the Excel template, fill it, upload it: rows are checked with the same rules as the
// grid and shown here before anything is saved.
function ImportCard({ meta, params, onDone }) {
  const [rows, setRows] = useState(null); // parsed template rows
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  const downloadTemplate = async () => {
    const res = await api.get('/timetable/template', { params, responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `timetable-template-${meta.academicYear}-${meta.semType}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const wb = XLSX.read(await file.arrayBuffer());
    const sheet = wb.Sheets['TT Data'] || wb.Sheets[wb.SheetNames[0]];
    const keys = ['semKey', 'section', 'day', 'startPeriod', 'count', 'kind', 'subjectCode', 'title', 'batch', 'room', 'faculty'];
    const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }).slice(1);
    const parsed = raw.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])));
    setRows(parsed);
    setBusy(true);
    try {
      const res = await api.post('/timetable/import/preview', { ...params, rows: parsed });
      setPreview(res.data);
    } finally {
      setBusy(false);
    }
  };

  const commit = async (acceptWarnings) => {
    setBusy(true);
    try {
      const res = await api.post('/timetable/import/commit', { ...params, rows, acceptWarnings });
      toast.success(`Imported ${res.data.saved} block(s). ${res.data.skipped} skipped.`);
      setRows(null);
      setPreview(null);
      onDone();
    } finally {
      setBusy(false);
    }
  };

  const badge = { ok: 'secondary', warning: 'outline', error: 'destructive' };
  return (
    <Card id="timetable-import" className="mt-4 transition-shadow">
      <CardHeader>
        <CardTitle className="text-base">Fill in a template and import</CardTitle>
        <CardDescription>
          The template lists this semester's classes, your faculty and subjects as dropdowns. Rows that clash are rejected with the reason; the rest import.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={downloadTemplate}>
            <Download className="w-4 h-4 mr-1" /> Download template
          </Button>
          <label className="inline-flex">
            <input type="file" accept=".xlsx,.xls" className="hidden" onChange={onFile} />
            <span className="inline-flex items-center rounded-md border px-3 h-9 text-sm cursor-pointer hover:bg-accent">
              <Upload className="w-4 h-4 mr-1" /> Upload filled template
            </span>
          </label>
        </div>

        {preview && (
          <div className="space-y-2">
            <div className="flex gap-2 items-center flex-wrap text-sm">
              <Badge variant="secondary">OK: {preview.summary.ok}</Badge>
              <Badge variant="outline">Warnings: {preview.summary.warning}</Badge>
              <Badge variant="destructive">Rejected: {preview.summary.error}</Badge>
              <Button size="sm" disabled={busy || preview.summary.ok + preview.summary.warning === 0} onClick={() => commit(false)}>
                Import the OK rows
              </Button>
              {preview.summary.warning > 0 && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => commit(true)}>
                  Import OK + warning rows
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => { setRows(null); setPreview(null); }}>Cancel</Button>
            </div>
            <div className="max-h-72 overflow-y-auto border rounded text-xs">
              <table className="w-full">
                <tbody>
                  {preview.data.map((r) => (
                    <tr key={r.index} className="border-b align-top">
                      <td className="p-1 w-10">{r.index}</td>
                      <td className="p-1 w-24"><Badge variant={badge[r.status]}>{r.status}</Badge></td>
                      <td className="p-1">{r.row.semKey} {r.row.section} {r.row.day} p{r.row.startPeriod}x{r.row.count || 1} {r.row.title || r.row.subjectCode}</td>
                      <td className="p-1 text-muted-foreground">{r.messages.join(' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Scheme (syllabus course list) of each class. Upload the scheme PDF or the Excel template, check what was read,
// then save: the Course drop-down of the timetable and the printed codes and names follow it.
const SCHEME_CLASSES = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'M.Tech I', 'M.Tech II', 'M.Tech III', 'M.Tech IV'];
const SCHEME_TYPES = [
  ['core', 'Theory'],
  ['pe', 'Prof./Program elective'],
  ['oe', 'Open elective'],
  ['lab', 'Lab'],
  ['project', 'Project / seminar'],
];
const STATUS_CLS = { new: 'bg-emerald-100 text-emerald-800', changed: 'bg-amber-100 text-amber-800', same: 'bg-slate-100 text-slate-600' };

function SchemeCard({ onDone }) {
  const [list, setList] = useState([]);
  const [preview, setPreview] = useState(null); // { fileName, source, sems[], warnings[] }
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(() => api.get('/timetable/scheme/all').then((r) => setList(r.data.data)).catch(() => {}), []);
  useEffect(() => {
    loadList();
  }, [loadList]);

  const download = async () => {
    const res = await api.get('/timetable/scheme/template', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'scheme-template.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    setBusy(true);
    try {
      // the api instance defaults to JSON; multipart makes axios send the file itself
      const res = await api.post('/timetable/scheme/preview', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setPreview({ fileName: res.data.fileName, source: res.data.source, sems: res.data.data, warnings: res.data.warnings || [] });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not read this file');
    } finally {
      setBusy(false);
    }
  };

  const setSem = (si, patch) => setPreview((p) => ({ ...p, sems: p.sems.map((s, i) => (i === si ? { ...s, ...patch } : s)) }));
  const setCourse = (si, ci, patch) =>
    setPreview((p) => ({
      ...p,
      sems: p.sems.map((s, i) => (i === si ? { ...s, courses: s.courses.map((c, j) => (j === ci ? { ...c, ...patch } : c)) } : s)),
    }));

  const save = async () => {
    setBusy(true);
    try {
      const res = await api.post('/timetable/scheme/commit', {
        fileName: preview.fileName,
        source: preview.source,
        sems: preview.sems.map((s) => ({
          semKey: s.semKey,
          regulation: s.regulation,
          groups: s.groups,
          courses: s.courses.map((c) => ({ code: c.code, name: c.name, abbr: c.abbr, type: c.type, group: c.group, hours: c.hours, ltp: c.ltp, credits: c.credits, include: c.include })),
        })),
      });
      toast.success(`Scheme saved for ${res.data.saved.map((x) => `${x.semKey} (${x.courses})`).join(', ')}`);
      res.data.orphan?.forEach((o) => toast.warning(`${o.semKey}: ${o.slots} placed period(s) use a course that is not in the new scheme. They keep printing as before.`));
      setPreview(null);
      loadList();
      onDone?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save the scheme');
    } finally {
      setBusy(false);
    }
  };

  const reset = async (semKey) => {
    if (!window.confirm(`Go back to the built-in scheme of ${semKey}?`)) return;
    await api.delete(`/timetable/scheme/${encodeURIComponent(semKey)}`);
    toast.success(`${semKey}: built-in scheme restored`);
    loadList();
    onDone?.();
  };

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="text-base">Schemes (course lists of each semester)</CardTitle>
        <CardDescription>
          Upload the scheme PDF (or the Excel template) of a semester. You check what was read before anything is saved. The Course list of the
          Allot dialog and the codes and names printed in the timetables then follow it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex">
            <input type="file" accept=".pdf,.xlsx,.xls,.csv" className="hidden" onChange={onFile} disabled={busy} />
            <span className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground cursor-pointer">
              <Upload className="h-4 w-4" /> {busy && !preview ? 'Reading…' : 'Upload scheme (PDF / Excel)'}
            </span>
          </label>
          <Button variant="outline" onClick={download}>
            <Download className="h-4 w-4 mr-1" /> Excel template (current schemes)
          </Button>
        </div>

        {!preview && (
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b text-muted-foreground">
                  <th className="p-1">Class</th>
                  <th className="p-1">Regulation</th>
                  <th className="p-1">Courses</th>
                  <th className="p-1">Scheme in use</th>
                  <th className="p-1" />
                </tr>
              </thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.semKey} className="border-b">
                    <td className="p-1 font-medium">{r.semKey}</td>
                    <td className="p-1">{r.regulation || '-'}</td>
                    <td className="p-1">{r.courses || '-'}</td>
                    <td className="p-1 text-muted-foreground">
                      {r.source === 'uploaded' ? `Uploaded${r.fileName ? ` (${r.fileName})` : ''}` : r.source === 'built-in' ? 'Built-in' : 'None yet, upload one'}
                    </td>
                    <td className="p-1 text-right">
                      {r.source === 'uploaded' && r.builtIn && (
                        <Button size="sm" variant="ghost" onClick={() => reset(r.semKey)}>
                          Back to built-in
                        </Button>
                      )}
                      {r.source === 'uploaded' && !r.builtIn && (
                        <Button size="sm" variant="ghost" onClick={() => reset(r.semKey)}>
                          Remove
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {preview && (
          <div className="space-y-4">
            <p className="text-sm">
              Read from <b>{preview.fileName}</b>. Correct anything that is wrong, untick courses you do not need, then save. Saving replaces the
              scheme of that class.
            </p>
            {preview.warnings.map((w, i) => (
              <p key={i} className="text-xs text-amber-700 flex gap-1"><AlertTriangle className="h-3 w-3 mt-0.5" /> {w}</p>
            ))}
            {preview.sems.map((s, si) => (
              <div key={si} className="border rounded-md p-3 space-y-2">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <Label className="text-xs">Class</Label>
                    <select className={`${selectCls} w-36`} value={s.semKey} onChange={(e) => setSem(si, { semKey: e.target.value })}>
                      {!SCHEME_CLASSES.includes(s.semKey) && <option value={s.semKey}>{s.semKey} (not a class here)</option>}
                      {SCHEME_CLASSES.map((k) => (
                        <option key={k} value={k}>{k}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <Label className="text-xs">Regulation</Label>
                    <Input className="w-28" value={s.regulation || ''} onChange={(e) => setSem(si, { regulation: e.target.value })} />
                  </div>
                  <p className="text-xs text-muted-foreground pb-2">
                    {s.courses.filter((c) => c.include).length} of {s.courses.length} courses used
                    {s.hasExisting ? ' · replaces the scheme now in use' : ' · no scheme in use yet'}
                  </p>
                </div>
                {s.warnings?.map((w, i) => (
                  <p key={i} className="text-xs text-amber-700">{w}</p>
                ))}
                <div className="overflow-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left border-b text-muted-foreground">
                        <th className="p-1 w-8">Use</th>
                        <th className="p-1">Code</th>
                        <th className="p-1">Course name (as in the scheme)</th>
                        <th className="p-1">Short name</th>
                        <th className="p-1">Type</th>
                        <th className="p-1">Group</th>
                        <th className="p-1">Hrs</th>
                        <th className="p-1">Status</th>
                        <th className="p-1">In CBIT eSutra</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.courses.map((c, ci) => (
                        <tr key={ci} className={`border-b ${c.include ? '' : 'opacity-50'}`}>
                          <td className="p-1"><input type="checkbox" checked={c.include} onChange={(e) => setCourse(si, ci, { include: e.target.checked })} /></td>
                          <td className="p-1"><Input className="h-8 w-28 text-xs" value={c.code} onChange={(e) => setCourse(si, ci, { code: e.target.value })} /></td>
                          <td className="p-1"><Input className="h-8 min-w-64 text-xs" value={c.name} onChange={(e) => setCourse(si, ci, { name: e.target.value })} /></td>
                          <td className="p-1"><Input className="h-8 w-24 text-xs" value={c.abbr} onChange={(e) => setCourse(si, ci, { abbr: e.target.value.toUpperCase() })} /></td>
                          <td className="p-1">
                            <select className={`${selectCls} h-8 text-xs w-44`} value={c.type} onChange={(e) => setCourse(si, ci, { type: e.target.value })}>
                              {SCHEME_TYPES.map(([v, l]) => (
                                <option key={v} value={v}>{l}</option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1"><Input className="h-8 w-20 text-xs" value={c.group || ''} onChange={(e) => setCourse(si, ci, { group: e.target.value.toUpperCase() })} /></td>
                          <td className="p-1">{c.hours || '-'}</td>
                          <td className="p-1">
                            <span className={`rounded px-1.5 py-0.5 ${STATUS_CLS[c.status] || ''}`}>{c.status}</span>
                            {c.was && <div className="text-muted-foreground">was: {c.was.name}</div>}
                          </td>
                          <td className="p-1">{c.subject ? <span title={c.subject.name}>✓ {c.subject.name}</span> : <span className="text-muted-foreground">not found</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {s.removed?.length > 0 && (
                  <p className="text-xs text-amber-700">
                    In the scheme now in use but not in this file (they will be removed): {s.removed.map((c) => `${c.code} ${c.name}`).join(', ')}
                  </p>
                )}
              </div>
            ))}
            <div className="flex gap-2">
              <Button onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save scheme'}</Button>
              <Button variant="outline" onClick={() => setPreview(null)} disabled={busy}>Cancel</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Order faculty appear in individual timetables (and in the faculty dropdown). Starts as the
// department list order; move people up/down or to a position, then save.
function FacultyOrderCard({ faculty, onSaved }) {
  const [list, setList] = useState(faculty);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { if (!dirty) setList(faculty); }, [faculty, dirty]);

  const move = (from, to) => {
    if (to < 0 || to >= list.length || from === to) return;
    const next = list.slice();
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    setList(next);
    setDirty(true);
  };

  const save = async () => {
    await api.put('/timetable/faculty-order', { ids: list.map((f) => f._id) });
    setDirty(false);
    toast.success('Order saved. Used in individual timetables and downloads.');
    onSaved();
  };
  const reset = async () => {
    if (!window.confirm('Go back to the default department order?')) return;
    await api.delete('/timetable/faculty-order');
    setDirty(false);
    onSaved();
  };

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="text-base">Order of individual timetables</CardTitle>
        <CardDescription>
          Default is the department faculty list order. Use the arrows, or type a position and press Enter. Other-department
          faculty are downloaded as a separate file but keep their relative order.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="max-h-96 overflow-y-auto border rounded divide-y text-sm">
          {list.map((f, i) => (
            <div key={f._id} className="flex items-center gap-2 px-2 py-1">
              <Input
                key={`${f._id}-${i}`}
                className="h-8 w-14 text-center"
                defaultValue={i + 1}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') move(i, Math.max(1, Math.min(list.length, Number(e.currentTarget.value) || i + 1)) - 1);
                }}
              />
              <span className="flex-1">{f.fullName}</span>
              <Badge variant={f.group === 'other' ? 'outline' : 'secondary'}>{f.group === 'other' ? f.department || 'Other dept' : 'IT'}</Badge>
              <Button size="icon" variant="ghost" disabled={i === 0} onClick={() => move(i, i - 1)}><ArrowUp className="w-4 h-4" /></Button>
              <Button size="icon" variant="ghost" disabled={i === list.length - 1} onClick={() => move(i, i + 1)}><ArrowDown className="w-4 h-4" /></Button>
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <Button size="sm" disabled={!dirty} onClick={save}>Save order</Button>
          <Button size="sm" variant="outline" onClick={reset}>Reset to default order</Button>
          {dirty && <Button size="sm" variant="ghost" onClick={() => { setList(faculty); setDirty(false); }}>Discard changes</Button>}
        </div>
      </CardContent>
    </Card>
  );
}

// Signature pictures printed at the bottom of every timetable (Excel and PDF):
// Time Table in-charge on the left, Head of Department on the right.
const SIGN_SLOTS = [
  { key: 'ttIncharge', label: 'Time Table coordinator signature (bottom left)' },
  { key: 'ttIncharge2', label: 'Second Time Table member signature (bottom left, beside the first)' },
  { key: 'hod', label: 'Head of Department signature (bottom right)' },
];

// Reads a png/jpg, shrinks it to at most 500px wide and returns a data URL of the same type.
function readSignature(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g)$/i.test(file.type)) return reject(new Error('Please choose a PNG, JPG or JPEG picture'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 500 / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * k);
      canvas.height = Math.round(img.height * k);
      const ctx = canvas.getContext('2d');
      if (/png/i.test(file.type)) ctx.clearRect(0, 0, canvas.width, canvas.height);
      else { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL(/png/i.test(file.type) ? 'image/png' : 'image/jpeg', 0.9));
    };
    img.onerror = () => reject(new Error('Could not read that picture'));
    img.src = url;
  });
}

// Turns a photo or scan of a signature into a clean PNG: the paper / grey box becomes transparent, only the ink
// is kept (dark), and the picture is cropped to the signature. Prints sharply instead of as a grey rectangle.
async function cleanSignatureImage(dataUrl) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
  const scale = Math.min(1, 700 / img.width);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h);
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * d.data[i * 4] + 0.587 * d.data[i * 4 + 1] + 0.114 * d.data[i * 4 + 2];
  const sorted = Float32Array.from(lum).sort();
  const ink = sorted[Math.floor(sorted.length * 0.01)];
  const bg = sorted[Math.floor(sorted.length * 0.9)];
  const lo = bg - 0.35 * (bg - ink);
  const hi = bg - 0.7 * (bg - ink);
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let i = 0; i < w * h; i++) {
    const a = Math.max(0, Math.min(1, (lo - lum[i]) / Math.max(1, lo - hi)));
    d.data[i * 4] = 10; d.data[i * 4 + 1] = 20; d.data[i * 4 + 2] = 90; // dark blue ink
    d.data[i * 4 + 3] = Math.round(a * 255);
    if (a > 0.25) {
      const x = i % w; const y = Math.floor(i / w);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 <= x0 || y1 <= y0) return dataUrl; // nothing recognisable: keep the original
  g.putImageData(d, 0, 0);
  const pad = 6;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

function SignatureCard({ meta, params }) {
  const [sigs, setSigs] = useState(null);

  useEffect(() => {
    api.get('/timetable/settings', { params }).then((r) => setSigs(r.data.data.signatures || {})).catch(() => setSigs({}));
  }, [params]);
  if (!sigs) return null;

  const save = async (next) => {
    await api.put('/timetable/settings', { academicYear: meta.academicYear, semType: meta.semType, signatures: next });
    setSigs(next);
    toast.success('Signature saved. It appears on the next download.');
  };

  const pick = async (key, e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await readSignature(file);
      await save({ ...sigs, [key]: await cleanSignatureImage(raw).catch(() => raw) });
    } catch (err) {
      toast.error(err.message || 'Could not save the signature');
    }
  };

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="text-base">Signatures on the timetables</CardTitle>
        <CardDescription>
          Upload a PNG, JPG or JPEG (a photo of the signature on white paper is fine). The background is removed automatically so only the ink prints; use Clean background on one already uploaded. It is printed on every class,
          individual and lab timetable (Excel and PDF) and carried over to the next semester.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid md:grid-cols-2 gap-4">
        {SIGN_SLOTS.map(({ key, label }) => (
          <div key={key} className="space-y-2">
            <Label>{label}</Label>
            <div className="h-20 border rounded flex items-center justify-center bg-white">
              {sigs[key] ? <img src={sigs[key]} alt={label} className="max-h-16 max-w-full" /> : <span className="text-xs text-muted-foreground">No signature uploaded</span>}
            </div>
            <div className="flex gap-2">
              <label className="inline-flex">
                <input type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" className="hidden" onChange={(e) => pick(key, e)} />
                <span className="inline-flex items-center rounded-md border px-3 h-9 text-sm cursor-pointer hover:bg-accent">
                  <Upload className="w-4 h-4 mr-1" /> {sigs[key] ? 'Replace' : 'Upload'}
                </span>
              </label>
              {sigs[key] && (
                <Button size="sm" variant="outline" title="Remove the grey / white background so it prints as ink only" onClick={async () => save({ ...sigs, [key]: await cleanSignatureImage(sigs[key]).catch(() => sigs[key]) })}>
                  Clean background
                </Button>
              )}
              {sigs[key] && (
                <Button size="sm" variant="ghost" onClick={() => save({ ...sigs, [key]: '' })}>
                  <Trash2 className="w-4 h-4 mr-1" /> Remove
                </Button>
              )}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
