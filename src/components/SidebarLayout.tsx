import { useState, type ReactNode } from 'react';
import { GraduationCap, LogOut, Menu, X, type LucideIcon } from 'lucide-react';
import type { AuthUser } from '../types/academic.ts';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
}

interface SidebarLayoutProps {
  user: AuthUser;
  navItems: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  onSignOut: () => void;
  pageTitle: string;
  breadcrumb: string;
  headerActions?: ReactNode;
  children: ReactNode;
}

export function SidebarLayout({
  user,
  navItems,
  activeTab,
  onSelectTab,
  onSignOut,
  pageTitle,
  breadcrumb,
  headerActions,
  children,
}: SidebarLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const roleLabel =
    user.role === 'admin' ? 'Administrator' : user.role === 'faculty' ? 'Faculty' : 'Student';

  const handleNavClick = (id: string) => {
    onSelectTab(id);
    setMobileOpen(false);
  };

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-navy-900 text-slate-200 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-600 text-white">
              <GraduationCap className="h-4.5 w-4.5" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-white">
              ScholaGap
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-slate-300 hover:bg-white/10 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`flex w-full items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors ${
                  active
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-4">
          <div className="mb-3">
            <p className="truncate text-sm font-semibold text-white">{user.fullName}</p>
            <p className="mt-0.5 truncate text-xs text-slate-300">
              {roleLabel}
              {user.studentId ? ` · ${user.studentId}` : ''}
              {user.department && !user.studentId ? ` · ${user.department}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-xs text-slate-500">{breadcrumb}</p>
              <h1 className="truncate font-display text-base font-bold text-navy-900 sm:text-lg">
                {pageTitle}
              </h1>
            </div>
          </div>

          {headerActions && (
            <div className="flex shrink-0 items-center gap-2.5">{headerActions}</div>
          )}
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
