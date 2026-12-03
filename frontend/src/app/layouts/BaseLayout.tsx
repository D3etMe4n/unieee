import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '@/shared/auth/AuthContext';

export function BaseLayout() {
  const { session, logout } = useAuth();

  return (
    <div style={{ fontFamily: 'system-ui, sans-serif', minHeight: '100vh' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.75rem 1.5rem',
          borderBottom: '1px solid #e2e8f0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
          <strong>unieee</strong>
          <nav style={{ display: 'flex', gap: '0.75rem' }}>
            {session?.user.roles.includes('STUDENT') ? <Link to="/student">Student</Link> : null}
            {session?.user.roles.includes('LECTURER') ? <Link to="/lecturer">Lecturer</Link> : null}
            {session?.user.roles.includes('ACADEMIC_ADMIN') ? (
              <>
                <Link to="/admin/academic">Academic</Link>
                <Link to="/admin/operations">Operations</Link>
                <Link to="/admin/enrollment">Enrollment</Link>
              </>
            ) : null}
          </nav>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          {session ? (
            <>
              <span>{session.user.username}</span>
              <button type="button" onClick={logout}>
                Sign out
              </button>
            </>
          ) : null}
        </div>
      </header>
      <main style={{ padding: '1.5rem' }}>
        <Outlet />
      </main>
    </div>
  );
}
