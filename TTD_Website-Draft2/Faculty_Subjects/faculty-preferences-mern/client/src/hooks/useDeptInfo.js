import { useEffect, useState } from 'react';
import api from '../utils/api';

// The departments, the one this request works in, and how each allocates subjects. Kept outside React so the sidebar
// rebuilding never blanks it; every mount refreshes it quietly.
let cached = null;
const subs = new Set();
export const refreshDeptInfo = () =>
  api.get('/departments').then((r) => { cached = r.data.data; subs.forEach((f) => f(cached)); return cached; });

export const currentDeptOf = (info) => info?.departments.find((d) => d.code === info.current) || null;
export const isDirectAllocation = (info) => currentDeptOf(info)?.allocationMode === 'direct';

export default function useDeptInfo() {
  const [info, setInfo] = useState(cached);
  useEffect(() => {
    subs.add(setInfo);
    refreshDeptInfo().catch(() => {});
    return () => { subs.delete(setInfo); };
  }, []);
  return info;
}
