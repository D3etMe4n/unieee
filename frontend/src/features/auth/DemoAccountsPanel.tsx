import { useState } from 'react';
import { DEMO_ACCOUNTS, ROLE_LABELS_VI, type DemoAccount } from '@/shared/auth/demoAccounts';
import type { UserRole } from '@/shared/auth/types';
import { CheckIcon, CopyIcon } from '@/shared/ui/icons';

interface DemoAccountsPanelProps {
  onSelectAccount: (username: string) => void;
}

const ROLE_ORDER: readonly UserRole[] = ['ACADEMIC_ADMIN', 'LECTURER', 'STUDENT'];

export function DemoAccountsPanel({ onSelectAccount }: DemoAccountsPanelProps) {
  const [copiedUsername, setCopiedUsername] = useState<string | null>(null);

  const handleCopyPassword = async (account: DemoAccount) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(account.password);
      }
      setCopiedUsername(account.username);
      window.setTimeout(() => {
        setCopiedUsername((curr) => (curr === account.username ? null : curr));
      }, 2000);
    } catch {
      setCopiedUsername(null);
    }
  };

  return (
    <section className="auth-card" aria-labelledby="demo-accounts-heading">
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h2 id="demo-accounts-heading" style={{ margin: 0 }}>
            Tài khoản dùng thử theo vai trò (Chế độ Demo)
          </h2>
          <span className="badge badge-reserved">OIDC PKCE + prompt=login</span>
        </div>
        <p className="page-subtitle" style={{ marginTop: '0.35rem' }}>
          Hệ thống chuyển hướng tới Keycloak nội bộ với tên đăng nhập điền sẵn. Hãy sao chép mật
          khẩu tương ứng để đăng nhập thử nghiệm từng kịch bản.
        </p>
      </div>

      <div className="demo-grid">
        {ROLE_ORDER.map((role) => {
          const accounts = DEMO_ACCOUNTS.filter((acc) => acc.role === role);
          return (
            <div key={role} className="demo-role-group">
              <h3 style={{ margin: 0 }}>{ROLE_LABELS_VI[role]}</h3>
              {accounts.map((acc) => {
                const isCopied = copiedUsername === acc.username;
                return (
                  <article key={acc.username} className="demo-account-item">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong>{acc.displayName}</strong>
                      <span className="mono badge badge-neutral">{acc.username}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.83rem' }} className="text-muted">
                      {acc.scenarioVi}
                    </p>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                      <span className="mono" style={{ fontSize: '0.82rem' }}>
                        Mật khẩu: {acc.password}
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void handleCopyPassword(acc)}
                      >
                        {isCopied ? <CheckIcon /> : <CopyIcon />}
                        {isCopied ? 'Đã sao chép' : 'Sao chép mật khẩu'}
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onSelectAccount(acc.username)}
                    >
                      Đăng nhập với tài khoản này
                    </button>
                  </article>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
