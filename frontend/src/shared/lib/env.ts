export const env = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '',
  oidcIssuerBase:
    (import.meta.env.VITE_OIDC_ISSUER_BASE as string | undefined) ?? '/auth/realms/unieee',
  oidcClientId: (import.meta.env.VITE_OIDC_CLIENT_ID as string | undefined) ?? 'unieee-web',
} as const;
