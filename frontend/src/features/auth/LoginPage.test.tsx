import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '@/features/auth/LoginPage';
import { AuthProvider, SESSION_STORAGE_KEY } from '@/shared/auth/AuthContext';
import { DEMO_ACCOUNTS } from '@/shared/auth/demoAccounts';
import { PKCE_STATE_STORAGE_KEY, PKCE_VERIFIER_STORAGE_KEY } from '@/shared/auth/oidcPkce';

describe('LoginPage', () => {
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    delete window.__UNIEEE_CONFIG__;
    assignMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        ...originalLocation,
        origin: 'https://localhost:8443',
        assign: assignMock,
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    delete window.__UNIEEE_CONFIG__;
    sessionStorage.clear();
  });

  it('hides DemoAccountsPanel when demoMode is false', () => {
    window.__UNIEEE_CONFIG__ = { demoMode: false };

    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Đăng nhập qua Keycloak' })).toBeInTheDocument();
    expect(screen.queryByText(/Tài khoản dùng thử theo vai trò/i)).not.toBeInTheDocument();
    expect(screen.queryByText('sv.demo01')).not.toBeInTheDocument();
  });

  it('renders all 6 demo accounts when demoMode is true, copies password, and switches account via prompt=login & login_hint', async () => {
    const user = userEvent.setup();
    window.__UNIEEE_CONFIG__ = { demoMode: true };

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    sessionStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'old.at.sig',
        refreshToken: null,
        idToken: null,
        expiresAtMs: Date.now() + 300_000,
        user: {
          subject: 's1',
          username: 'admin01',
          email: null,
          roles: ['ACADEMIC_ADMIN'],
          studentId: null,
          lecturerId: null,
        },
      }),
    );
    sessionStorage.setItem(PKCE_STATE_STORAGE_KEY, 'stale-state');
    sessionStorage.setItem(PKCE_VERIFIER_STORAGE_KEY, 'stale-verifier');

    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>,
    );

    const demoRegion = screen.getByRole('region', { name: /Tài khoản dùng thử theo vai trò/i });
    for (const acc of DEMO_ACCOUNTS) {
      expect(within(demoRegion).getByText(acc.username)).toBeInTheDocument();
    }

    const copyButtons = screen.getAllByRole('button', { name: /Sao chép mật khẩu/i });
    expect(copyButtons).toHaveLength(DEMO_ACCOUNTS.length);

    // First account in ROLE_ORDER is ACADEMIC_ADMIN -> admin01
    await user.click(copyButtons[0]);
    expect(writeTextMock).toHaveBeenCalledWith('Admin@123');
    expect(screen.getByRole('button', { name: /Đã sao chép/i })).toBeInTheDocument();

    // Switch to sv.demo01 (4th item in ROLE_ORDER: admin01, gv.demo01, gv.demo02, sv.demo01)
    const switchButtons = screen.getAllByRole('button', { name: 'Đăng nhập với tài khoản này' });
    expect(switchButtons).toHaveLength(DEMO_ACCOUNTS.length);
    await user.click(switchButtons[3]);

    expect(sessionStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(assignMock).toHaveBeenCalledTimes(1);
    const redirectUrl = new URL(assignMock.mock.calls[0][0] as string, 'https://localhost:8443');
    expect(redirectUrl.searchParams.get('prompt')).toBe('login');
    expect(redirectUrl.searchParams.get('login_hint')).toBe('sv.demo01');
  });
});
