export function getDemoMode(): boolean {
  const viteDemo = import.meta.env.VITE_DEMO_MODE as string | undefined;
  if (viteDemo === 'false') {
    return false;
  }
  if (typeof window !== 'undefined' && window.__UNIEEE_CONFIG__?.demoMode === true) {
    return true;
  }
  return viteDemo === 'true';
}

export const env = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '',
  oidcIssuerBase:
    (import.meta.env.VITE_OIDC_ISSUER_BASE as string | undefined) ?? '/auth/realms/unieee',
  oidcClientId: (import.meta.env.VITE_OIDC_CLIENT_ID as string | undefined) ?? 'unieee-web',
  get demoMode(): boolean {
    return getDemoMode();
  },
} as const;
