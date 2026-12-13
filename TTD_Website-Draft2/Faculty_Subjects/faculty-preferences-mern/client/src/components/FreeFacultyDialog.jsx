import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import api from '../utils/api';

// Opens when a faculty member clicks one of their periods: who is free then (all hours of a 2- or 3-hour block).
export function FreeFacultyDialog({ meta, params, facultyId, day, period, onClose }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setData(null); setFailed(false);
    api.get('/timetable/free-faculty', { params: { ...params, day, period, facultyId } }).then((r) => setData(r.data.data)).catch(() => setFailed(true));
  }, [day, period, facultyId]);

  const hours = data?.periods.length || 1;
  const when = (ps) => ps.map((p) => `P${p}`).join(', ');
  const chip = (f, extra) => (
    <span key={f.id} className={`rounded-full border px-2 py-0.5 text-sm ${f.teachesSection ? 'bg-emerald-50 border-emerald-300' : ''}`}>
      {f.fullName}{f.teachesSection ? ' ★' : ''} <span className="text-xs text-muted-foreground">{extra || `${f.periodsThatDay}p`}</span>
    </span>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-background rounded-xl shadow-xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Who is free</h2>
            <p className="text-sm text-muted-foreground">
              {meta.days[day]} · {data ? `${hours === 1 ? 'Period' : 'Periods'} ${data.periods.join(', ')}` : `Period ${period}`}
              {data?.classes.map((c, i) => <span key={i}> · {c.title || c.kind} ({c.semKey} {c.section}{c.batch ? `, ${c.batch}` : ''})</span>)}
            </p>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted" aria-label="Close"><X className="w-5 h-5" /></button>
        </div>
        {failed && <p className="text-sm text-destructive">Could not load.</p>}
        {!failed && !data && <p className="text-sm text-muted-foreground">Loading…</p>}
        {data && (
          <>
            <div>
              <div className="text-sm font-semibold mb-1.5">
                {hours === 1 ? 'Free in this period' : `Free for all ${hours} hours (${when(data.periods)})`}
              </div>
              {data.free.length ? <div className="flex flex-wrap gap-1.5">{data.free.map((f) => chip(f))}</div> : <p className="text-sm text-muted-foreground">Nobody is free{hours > 1 ? ' for the whole block' : ''}.</p>}
            </div>
            {data.partial.length > 0 && (
              <div>
                <div className="text-sm font-semibold mb-1.5">Free for only some of the hours</div>
                <div className="flex flex-wrap gap-1.5">{data.partial.map((f) => chip(f, `free ${when(f.freePeriods)}`))}</div>
              </div>
            )}
            <p className="text-xs text-muted-foreground">★ teaches this section · “2p” = periods that faculty member already has that day. This only helps you ask a colleague; it does not change the timetable.</p>
          </>
        )}
      </div>
    </div>
  );
}
