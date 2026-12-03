import { useCallback, useMemo } from 'react';
import { apiRequest, type HttpRequestOptions } from '@/shared/api/httpClient';
import { useAuth } from '@/shared/auth/AuthContext';

export type ApiClientRequestOptions = Omit<HttpRequestOptions, 'token' | 'onUnauthorizedRefresh'>;

export interface ApiClient {
  request: <T>(path: string, options?: ApiClientRequestOptions) => Promise<T>;
}

export function useApiClient(): ApiClient {
  const { getValidAccessToken, refreshSession } = useAuth();

  const request = useCallback(
    async <T>(path: string, options: ApiClientRequestOptions = {}): Promise<T> => {
      const token = await getValidAccessToken();
      return apiRequest<T>(path, {
        ...options,
        token,
        onUnauthorizedRefresh: async () => {
          const refreshed = await refreshSession();
          return refreshed?.accessToken ?? null;
        },
      });
    },
    [getValidAccessToken, refreshSession],
  );

  return useMemo(() => ({ request }), [request]);
}
