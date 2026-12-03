import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthProvider, SESSION_STORAGE_KEY } from '@/shared/auth/AuthContext';
import { RoleGuard } from '@/shared/auth/RoleGuard';
import type { AuthSession, UserRole } from '@/shared/auth/types';

function seedSession(roles: UserRole[], username = 'sv.demo01') {
  const session: AuthSession = {
    accessToken: 'fake.token.sig',
    refreshToken: null,
    idToken: null,
    expiresAtMs: Date.now() + 300_000,
    user: {
      subject: 'sub-1',
      username,
      email: `${username}@unieee.edu.vn`,
      roles,
      studentId: roles.includes('STUDENT') ? 'stu-1' : null,
      lecturerId: roles.includes('LECTURER') ? 'lec-1' : null,
    },
  };
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
}

function renderWithGuard(allowedRoles: readonly UserRole[], initialPath = '/protected') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<div data-testid="login-page">Trang đăng nhập</div>} />
          <Route path="/" element={<div data-testid="home-page">Trang chủ</div>} />
          <Route element={<RoleGuard allowedRoles={allowedRoles} />}>
            <Route path="/protected" element={<div data-testid="protected-child">Nội dung được bảo vệ</div>} />
          </Route>
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('RoleGuard', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it('redirects unauthenticated users to /login', () => {
    renderWithGuard(['STUDENT']);
    expect(screen.getByTestId('login-page')).toBeInTheDocument();
    expect(screen.queryByTestId('protected-child')).not.toBeInTheDocument();
  });

  it('renders Vietnamese 403 access denied view when role does not match', () => {
    seedSession(['STUDENT'], 'sv.demo01');
    renderWithGuard(['LECTURER']);

    expect(screen.queryByTestId('protected-child')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /403 — Không có quyền truy cập/i })).toBeInTheDocument();
    expect(screen.getByText('FORBIDDEN')).toBeInTheDocument();
    expect(screen.getByText('sv.demo01')).toBeInTheDocument();
    expect(screen.getByText('Giảng viên')).toBeInTheDocument();
    expect(screen.getByText('Sinh viên')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Quay về cổng mặc định của bạn/i })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('renders protected child route when role matches', () => {
    seedSession(['LECTURER'], 'gv.demo01');
    renderWithGuard(['LECTURER']);

    expect(screen.getByTestId('protected-child')).toBeInTheDocument();
    expect(screen.queryByText(/403 — Không có quyền truy cập/i)).not.toBeInTheDocument();
  });
});
