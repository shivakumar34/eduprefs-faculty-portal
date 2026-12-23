import { useEffect, useState } from 'react';
import { DashboardLayout } from '../components/DashboardLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import TimetableDashboard, { DepartmentToday, useTimetableDashboard } from '../components/TimetableDashboard';
import api from '../utils/api';
import { BookOpen, Users, ListOrdered, BarChart3, ArrowRight, CheckCircle2, Clock, CalendarDays, ChevronDown } from 'lucide-react';

// Shortcuts folded into one expandable card so the dashboard stays tidy
function MoreLinks({ items, navigate }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center justify-between px-6 py-3 text-sm font-medium">
        <span>More actions</span>
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <CardContent className="grid gap-2 pt-0">
          {items.map(([title, hint, Icon, to]) => (
            <button key={to} type="button" onClick={() => navigate(to)} className="flex items-center gap-3 rounded-md border p-3 text-left hover:bg-muted">
              <Icon className="w-5 h-5 text-accent shrink-0" />
              <span className="flex-1"><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ))}
        </CardContent>
      )}
    </Card>
  );
}

export default function Dashboard() {
  const { user, isAdmin, isStaff, can } = useAuth();
  const navigate = useNavigate();
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [allPreferences, setAllPreferences] = useState([]);
  const [userPreference, setUserPreference] = useState(null);
  const [allocations, setAllocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const tt = useTimetableDashboard();

  useEffect(() => {
    if (isStaff) { setLoading(false); return; } // office accounts have no faculty dashboard
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [subjectsRes, usersRes, preferencesRes] = await Promise.all([
        api.get('/subjects'),
        isAdmin ? api.get('/users') : Promise.resolve({ data: { data: [] } }),
        isAdmin ? api.get('/preferences') : api.get('/preferences/my/preference'),
      ]);

      setSubjects(subjectsRes.data.data || []);
      setTeachers(usersRes.data.data || []);
      
      if (isAdmin) {
        setAllPreferences(preferencesRes.data.data || []);
      } else {
        setUserPreference(preferencesRes.data.data || null);
        const allocRes = await api.get('/allocations/my-subjects');
        setAllocations(allocRes.data.data || []);
      }
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  if (isStaff) return <Navigate to={can('timetableView') ? '/timetable' : '/downloads'} replace />;

  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-64">
          <div className="text-muted-foreground">Loading...</div>
        </div>
      </DashboardLayout>
    );
  }

  const teacherCount = teachers.filter((t) => t.role === 'teacher').length;
  const subjectCount = subjects.length;
  // Only count preferences where the teacher still exists (filter out orphaned records)
  const validPreferences = allPreferences.filter(p => p.teacher && p.teacher._id);
  const preferencesSubmitted = validPreferences.length;
  const pendingPreferences = Math.max(0, teacherCount - preferencesSubmitted);

  return (
    <DashboardLayout>
      <div className="space-y-6 animate-fade-in">
        {/* The HOD sees who is free and who is in class first; everything else follows below */}
        {tt?.department && tt.isHod && <DepartmentToday d={tt} />}

        {/* Welcome Section */}
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight" style={{fontFamily: 'Poppins, sans-serif', letterSpacing: '-0.02em'}}>
            Welcome back, {user?.fullName?.split(' ')[0] || 'User'}
          </h1>
          <p className="text-muted-foreground">
            {isAdmin
              ? "Subject allocation and timetable at a glance"
              : 'Your subject preferences and timetable'}
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2 items-start">
          {/* Left: subject allocation */}
          <section className="space-y-4">
            <h2 className="text-lg font-semibold flex items-center gap-2"><ListOrdered className="w-5 h-5 text-accent" /> Subject allocation</h2>
            {isAdmin ? (
              <>
                <div className="grid gap-3 grid-cols-2">
                  {[
                    ['Total Teachers', teacherCount, 'Registered faculty', Users, 'text-accent'],
                    ['Subjects', subjectCount, 'Available for selection', BookOpen, 'text-accent'],
                    ['Submitted', preferencesSubmitted, 'Preference lists received', CheckCircle2, 'text-success'],
                    ['Pending', pendingPreferences, 'Awaiting submission', Clock, 'text-warning'],
                  ].map(([label, n, hint, Icon, tone]) => (
                    <Card key={label}>
                      <CardHeader className="flex flex-row items-center justify-between pb-1">
                        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
                        <Icon className={`h-4 w-4 ${tone}`} />
                      </CardHeader>
                      <CardContent>
                        <div className="text-2xl font-bold">{n}</div>
                        <p className="text-xs text-muted-foreground">{hint}</p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <MoreLinks items={[
                  ['Manage Teachers', 'View and manage faculty accounts', Users, '/admin/teachers'],
                  ['Manage Subjects', 'Add, edit, or remove subjects', BookOpen, '/admin/subjects'],
                  ['View Preferences', 'Analyze and export preference data', BarChart3, '/admin/preferences'],
                ]} navigate={navigate} />
              </>
            ) : (
              <>
                {allocations.length > 0 && (
                  <div className="bg-emerald-50 border-l-4 border-emerald-500 p-4 rounded-r-md shadow-sm animate-fade-in">
                    <h3 className="text-emerald-800 font-bold text-base mb-2">🎉 Subjects allocated to you</h3>
                    <div className="grid gap-2">
                      {allocations.map((alloc) => (
                        <div key={alloc._id} className="bg-white border border-emerald-100 p-3 rounded shadow-sm flex items-center justify-between">
                          <div>
                            <div className="font-semibold text-slate-800">{alloc.subject?.name}</div>
                            <div className="text-sm text-slate-500">Code: {alloc.subject?.code} | Sem: {alloc.subject?.semester}</div>
                          </div>
                          <div className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2 py-1 rounded">{alloc.subject?.program}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <Card className="animate-slide-up">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base"><ListOrdered className="w-5 h-5 text-accent" /> Your Preference Status</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {userPreference ? (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-success"><CheckCircle2 className="w-5 h-5" /><span className="font-medium">Preferences submitted</span></div>
                        <p className="text-sm text-muted-foreground">
                          You've ranked {userPreference.rankedSubjects?.length || 0} subject(s). Last updated: {userPreference.updatedAt ? new Date(userPreference.updatedAt).toLocaleDateString() : 'N/A'}
                        </p>
                        <Button onClick={() => navigate('/preferences')}>Edit Preferences <ArrowRight className="ml-2 w-4 h-4" /></Button>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 text-warning"><Clock className="w-5 h-5" /><span className="font-medium">No preferences submitted yet</span></div>
                        <p className="text-sm text-muted-foreground">Browse available subjects and submit your ranked preference list.</p>
                        <Button variant="accent" onClick={() => navigate('/preferences')}>Submit Preferences <ArrowRight className="ml-2 w-4 h-4" /></Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
                <MoreLinks items={[
                  ['Browse Subjects', `${subjectCount} subject(s) available`, BookOpen, '/subjects'],
                  ['Your Profile', user?.department || 'Update your personal information', Users, '/profile'],
                ]} navigate={navigate} />
              </>
            )}
          </section>

          {/* Right: timetable. An admin who also teaches sees the teaching side first */}
          <section className={`space-y-4 ${isAdmin && tt?.totalPeriods > 0 ? 'order-first' : ''}`}>
            <h2 className="text-lg font-semibold flex items-center gap-2"><CalendarDays className="w-5 h-5 text-accent" /> Timetable</h2>
            <TimetableDashboard d={tt} />
          </section>
        </div>

        {tt?.department && !tt.isHod && <DepartmentToday d={tt} />}
      </div>
    </DashboardLayout>
  );
}
