import useDeptInfo, { isDirectAllocation } from '../../hooks/useDeptInfo';
import AdminAllocationPage from './AdminAllocationPage';
import DirectAssignPage from './DirectAssignPage';

// One address, two ways of allocating, chosen by the department (Departments page).
export default function AllocateSwitch() {
  const info = useDeptInfo();
  if (!info) return <div className="loading">Loading...</div>;
  return isDirectAllocation(info) ? <DirectAssignPage /> : <AdminAllocationPage />;
}
