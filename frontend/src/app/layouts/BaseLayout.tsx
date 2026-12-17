import { useState, type ReactNode } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '@/shared/auth/AuthContext';
import { DEMO_ACCOUNTS, ROLE_LABELS_VI } from '@/shared/auth/demoAccounts';
import type { UserRole } from '@/shared/auth/types';
import { getDemoMode } from '@/shared/lib/env';
import {
  AwardIcon,
  BookOpenIcon,
  CalendarIcon,
  ClipboardListIcon,
  LogOutIcon,
  MenuIcon,
  RefreshCwIcon,
  SettingsIcon,
  SparklesIcon,
  XIcon,
} from '@/shared/ui/icons';

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  icon: ReactNode;
}

const STUDENT_NAV: readonly NavItem[] = [
  { to: '/student', label: 'Đăng ký học phần', end: true, icon: <BookOpenIcon /> },
  { to: '/student/timetable', label: 'Thời khóa biểu', icon: <CalendarIcon /> },
  { to: '/student/grades', label: 'Kết quả học tập', icon: <AwardIcon /> },
  { to: '/student/survey', label: 'Khảo sát nguyện vọng', icon: <ClipboardListIcon /> },
  { to: '/student/advisor', label: 'Trợ lý AI xếp lịch', icon: <SparklesIcon /> },
];

const LECTURER_NAV: readonly NavItem[] = [
  { to: '/lecturer', label: 'Lịch giảng dạy & Lớp học phần', icon: <CalendarIcon /> },
];

const ADMIN_NAV: readonly NavItem[] = [
  { to: '/admin/academic', label: 'Danh mục học vụ', icon: <BookOpenIcon /> },
  { to: '/admin/operations', label: 'Lớp học, Tài khoản & Khảo sát', icon: <ClipboardListIcon /> },
  { to: '/admin/enrollment', label: 'Cổng đăng ký & Ghi danh', icon: <SettingsIcon /> },
];

function getPortalLabel(roles: readonly UserRole[]): string {
  if (roles.includes('ACADEMIC_ADMIN')) {
    return 'Cổng Phòng Đào tạo';
  }
  if (roles.includes('LECTURER')) {
    return 'Cổng Giảng viên';
  }
  if (roles.includes('STUDENT')) {
    return 'Cổng Sinh viên';
  }
  return 'Cổng Học vụ';
}

export function BaseLayout() {
  const { session, logout, switchDemoAccount } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const demoMode = getDemoMode();

  const roles = session?.user.roles ?? [];
  const portalLabel = getPortalLabel(roles);
  const primaryRoleLabel =
    roles.length > 0 ? roles.map((role) => ROLE_LABELS_VI[role] ?? role).join(', ') : 'Chưa gán vai trò';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="topbar-menu-btn"
            aria-label={mobileMenuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((prev) => !prev)}
          >
            {mobileMenuOpen ? <XIcon /> : <MenuIcon />}
          </button>
          <span className="topbar-brand">unieee</span>
          <span className="topbar-portal-tag">{portalLabel}</span>
        </div>

        <div className="topbar-right">
          {demoMode ? (
            <div className="demo-switcher">
              <button
                type="button"
                className="btn btn-sm"
                aria-expanded={demoMenuOpen}
                onClick={() => setDemoMenuOpen((prev) => !prev)}
              >
                <RefreshCwIcon />
                Đổi tài khoản demo
              </button>
              {demoMenuOpen ? (
                <div className="demo-popover" role="dialog" aria-label="Chuyển nhanh tài khoản demo">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>Chuyển nhanh vai trò (Demo)</strong>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setDemoMenuOpen(false)}
                      aria-label="Đóng bảng chuyển tài khoản"
                    >
                      <XIcon />
                    </button>
                  </div>
                  {DEMO_ACCOUNTS.map((acc) => {
                    const isCurrent = session?.user.username === acc.username;
                    return (
                      <div key={acc.username} className="demo-account-item">
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                          <span className="mono" style={{ fontWeight: 600 }}>
                            {acc.username}
                          </span>
                          <span className="badge badge-neutral">{acc.roleLabelVi}</span>
                        </div>
                        <span style={{ fontSize: '0.82rem' }}>{acc.displayName}</span>
                        <button
                          type="button"
                          className={`btn btn-sm ${isCurrent ? '' : 'btn-primary'}`}
                          disabled={isCurrent}
                          onClick={() => {
                            setDemoMenuOpen(false);
                            void switchDemoAccount(acc.username);
                          }}
                        >
                          {isCurrent ? 'Đang đăng nhập' : 'Đăng nhập với tài khoản này'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {session ? (
            <div className="topbar-user">
              <span className="badge badge-accent">{primaryRoleLabel}</span>
              <span className="mono" style={{ fontWeight: 600 }}>
                {session.user.username}
              </span>
              <button type="button" className="btn btn-sm" onClick={logout}>
                <LogOutIcon />
                Đăng xuất
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <div className="shell-body">
        <div
          className={`sidebar-backdrop ${mobileMenuOpen ? 'open' : ''}`}
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />

        <aside className={`sidebar ${mobileMenuOpen ? 'open' : ''}`} aria-label="Điều hướng chính">
          {roles.includes('STUDENT') ? (
            <div>
              <div className="sidebar-section-title">Sinh viên</div>
              <nav className="sidebar-nav">
                {STUDENT_NAV.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>
          ) : null}

          {roles.includes('LECTURER') ? (
            <div>
              <div className="sidebar-section-title">Giảng viên</div>
              <nav className="sidebar-nav">
                {LECTURER_NAV.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>
          ) : null}

          {roles.includes('ACADEMIC_ADMIN') ? (
            <div>
              <div className="sidebar-section-title">Phòng Đào tạo</div>
              <nav className="sidebar-nav">
                {ADMIN_NAV.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>
          ) : null}
        </aside>

        <main className="main-workspace">
          <div className="workspace-inner">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
