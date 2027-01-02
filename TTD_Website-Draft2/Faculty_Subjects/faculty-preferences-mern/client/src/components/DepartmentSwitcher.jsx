import { useEffect, useState } from 'react';
import api from '../utils/api';

// Shows which department's data the page is working on. Admins can switch (college-level view); everyone else just sees theirs.
export default function DepartmentSwitcher() {
  const [info, setInfo] = useState(null);
  useEffect(() => { api.get('/departments').then((r) => setInfo(r.data.data)).catch(() => setInfo(null)); }, []);
  if (!info) return null;
  const name = info.departments.find((d) => d.code === info.current)?.name || info.current;
  if (!info.canSwitch) return <p className="mt-3 text-[11px] text-primary-foreground/70">Department: <b className="text-white">{name}</b></p>;
  return (
    <label className="mt-3 block text-[11px] text-primary-foreground/70">
      Department
      <select
        className="mt-1 w-full rounded-md bg-white/10 border border-white/20 px-2 py-1 text-xs text-white"
        value={info.current}
        onChange={(e) => { try { localStorage.setItem('dept', e.target.value); } catch { /* ignore */ } window.location.reload(); }}
      >
        {info.departments.map((d) => <option key={d.code} value={d.code} className="text-black">{d.code} - {d.name}</option>)}
      </select>
    </label>
  );
}
