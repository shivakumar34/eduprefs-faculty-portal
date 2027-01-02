import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import { Toaster } from './components/ui/sonner';

// Pages
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import ProfilePage from './pages/ProfilePage';
import SubjectsPage from './pages/SubjectsPage';
import PreferencesPage from './pages/PreferencesPage';
import AdminSubjectsPage from './pages/admin/AdminSubjectsPage';
import AdminTeachersPage from './pages/admin/AdminTeachersPage';
import AdminDepartmentsPage from './pages/admin/AdminDepartmentsPage';
import AdminPreferencesPage from './pages/admin/AdminPreferencesPage';
import AdminPreferenceFormPage from './pages/admin/AdminPreferenceFormPage';
import AdminAllocationPage from './pages/admin/AdminAllocationPage';
import TimetablePage from './pages/TimetablePage';
import CourseCoordinatorsPage from './pages/CourseCoordinatorsPage';
import FirstYearLabsPage from './pages/FirstYearLabsPage';
import ClassroomNoticePage from './pages/ClassroomNoticePage';
import MailTimetablesPage from './pages/MailTimetablesPage';
import WorkloadPage from './pages/WorkloadPage';
import OfficeDownloadsPage from './pages/OfficeDownloadsPage';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Toaster />
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <ProfilePage />
              </ProtectedRoute>
            }
          />
          
          <Route
            path="/subjects"
            element={
              <ProtectedRoute>
                <SubjectsPage />
              </ProtectedRoute>
            }
          />
          
          <Route
            path="/preferences"
            element={
              <ProtectedRoute>
                <PreferencesPage />
              </ProtectedRoute>
            }
          />
          
          {/* Admin Routes */}
          <Route
            path="/admin/subjects"
            element={
              <ProtectedRoute access="allocations">
                <AdminSubjectsPage />
              </ProtectedRoute>
            }
          />
          
          <Route
            path="/admin/departments"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminDepartmentsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/teachers"
            element={
              <ProtectedRoute access="users">
                <AdminTeachersPage />
              </ProtectedRoute>
            }
          />
          
          <Route
            path="/admin/preferences"
            element={
              <ProtectedRoute access="allocations">
                <AdminPreferencesPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/preferences/forms"
            element={
              <ProtectedRoute access="allocations">
                <AdminPreferenceFormPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/admin/allocate"
            element={
              <ProtectedRoute access="allocations">
                <AdminAllocationPage />
              </ProtectedRoute>
            }
          />
          
          <Route
            path="/downloads"
            element={
              <ProtectedRoute access="allocationsView">
                <OfficeDownloadsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/timetable"
            element={
              <ProtectedRoute>
                <TimetablePage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/workload"
            element={
              <ProtectedRoute access={['timetable', 'timetableView']}>
                <WorkloadPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/course-coordinators"
            element={
              <ProtectedRoute access={['timetable', 'timetableView']}>
                <CourseCoordinatorsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/first-year-labs"
            element={
              <ProtectedRoute access={['timetable', 'timetableView']}>
                <FirstYearLabsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/classroom-notice"
            element={
              <ProtectedRoute access={['timetable', 'timetableView']}>
                <ClassroomNoticePage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/mail-timetables"
            element={
              <ProtectedRoute access={['timetable']}>
                <MailTimetablesPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
