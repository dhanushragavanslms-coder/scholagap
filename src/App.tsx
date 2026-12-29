import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Compass,
  FileText,
  Loader2,
  Target,
  Users,
} from 'lucide-react';
import { GapRecoveryView } from './components/GapRecoveryView.tsx';
import { LoginView } from './components/LoginView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { SidebarLayout, type NavItem } from './components/SidebarLayout.tsx';
import { StudentDashboardView } from './components/StudentDashboardView.tsx';
import { StudentDetailModal } from './components/StudentDetailModal.tsx';
import { StudentManagementView } from './components/StudentManagementView.tsx';
import { apiFetch, getMemorySessionToken, setMemorySessionToken } from './lib/api.ts';
import { auth, logOutFirebase } from './lib/firebase.ts';
import type { AuthUser, DashboardAnalytics } from './types/academic.ts';

const ADMIN_NAV: NavItem[] = [
  { id: 'overview', label: 'Analytics Overview', icon: BarChart3 },
  { id: 'students', label: 'Student Data', icon: Users },
  { id: 'gaps', label: 'Gap Detection & Recovery', icon: Target },
  { id: 'reports', label: 'Reports & Export', icon: FileText },
];

const FACULTY_NAV: NavItem[] = [
  { id: 'overview', label: 'Academic Analytics', icon: BarChart3 },
  { id: 'students', label: 'Student Records', icon: BookOpen },
  { id: 'gaps', label: 'Gaps & Recovery', icon: Compass },
  { id: 'reports', label: 'Reports & Export', icon: FileText },
];

const STUDENT_NAV: NavItem[] = [
  { id: 'overview', label: 'My Dashboard', icon: BarChart3 },
  { id: 'gaps', label: 'My Learning Gaps', icon: Target },
  { id: 'recovery', label: 'Recovery Plan', icon: Compass },
  { id: 'reports', label: 'My Reports', icon: FileText },
];

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);
  const [activeTab, setActiveTab] = useState('overview');

  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [inspectedStudentId, setInspectedStudentId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(
    async (filters?: { department?: string; semester?: string }) => {
      setAnalyticsLoading(true);
      setBannerError(null);
      try {
        const params = new URLSearchParams();
        if (filters?.department) params.set('department', filters.department);
        if (filters?.semester) params.set('semester', filters.semester);
        const query = params.toString();
        const data = await apiFetch<DashboardAnalytics>(
          `/api/analytics/dashboard${query ? `?${query}` : ''}`,
        );
        setAnalytics(data);
      } catch (err) {
        setBannerError(err instanceof Error ? err.message : 'Unable to load dashboard analytics.');
      } finally {
        setAnalyticsLoading(false);
      }
    },
    [],
  );

  // Restore active Firebase Auth session on load if present
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (getMemorySessionToken()) {
        setBootstrapping(false);
        return;
      }
      if (firebaseUser) {
        try {
          const res = await apiFetch<{ user: AuthUser }>('/api/auth/me');
          setUser(res.user);
        } catch {
          setUser(null);
        }
      }
      setBootstrapping(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (user && (user.role === 'admin' || user.role === 'faculty')) {
      fetchAnalytics();
    }
  }, [user, fetchAnalytics]);

  const handleSignOut = async () => {
    setMemorySessionToken(null);
    await logOutFirebase().catch(() => {});
    setUser(null);
    setAnalytics(null);
    setActiveTab('overview');
  };

  const handleLoadDemo = async () => {
    setBannerError(null);
    try {
      await apiFetch('/api/demo/load', { method: 'POST' });
      await fetchAnalytics();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load demo data.');
    }
  };

  const handleClearDemo = async () => {
    setBannerError(null);
    try {
      await apiFetch('/api/demo/clear', { method: 'DELETE' });
      await fetchAnalytics();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to clear demo data.');
    }
  };

  if (bootstrapping) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-slate-600">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-teal-600" />
        Loading ScholaGap...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onAuthenticated={(authenticatedUser) => {
          setUser(authenticatedUser);
          setActiveTab('overview');
        }}
      />
    );
  }

  const navItems =
    user.role === 'admin' ? ADMIN_NAV : user.role === 'faculty' ? FACULTY_NAV : STUDENT_NAV;

  const currentNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];
  const roleTitle =
    user.role === 'admin'
      ? 'Admin Portal'
      : user.role === 'faculty'
        ? 'Faculty Portal'
        : 'Student Portal';

  return (
    <SidebarLayout
      user={user}
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      onSignOut={handleSignOut}
      breadcrumb={`ScholaGap / ${roleTitle}`}
      pageTitle={currentNav.label}
    >
      {bannerError && (
        <div
          role="alert"
          className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {bannerError}
        </div>
      )}

      {user.role === 'student' ? (
        <StudentDashboardView activeTab={activeTab} />
      ) : (
        <>
          {activeTab === 'overview' && (
            <OverviewView
              analytics={analytics}
              loading={analyticsLoading}
              role={user.role}
              onRefresh={fetchAnalytics}
              onLoadDemo={handleLoadDemo}
              onClearDemo={handleClearDemo}
              onInspectStudent={setInspectedStudentId}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'students' && (
            <StudentManagementView
              role={user.role}
              onDataChanged={fetchAnalytics}
              onInspectStudent={setInspectedStudentId}
            />
          )}

          {activeTab === 'gaps' && (
            <GapRecoveryView
              role={user.role}
              thresholds={analytics?.thresholds ?? null}
              onDataChanged={fetchAnalytics}
            />
          )}

          {activeTab === 'reports' && <ReportsView role={user.role} />}

          <StudentDetailModal
            studentId={inspectedStudentId}
            onClose={() => setInspectedStudentId(null)}
          />
        </>
      )}
    </SidebarLayout>
  );
}
