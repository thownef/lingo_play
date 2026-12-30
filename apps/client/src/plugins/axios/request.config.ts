import type { CreateAxiosDefaults, InternalAxiosRequestConfig } from 'axios';
import { getAuthState, sessionIn } from '@/shared/store/session-store';

export const axiosConfig: CreateAxiosDefaults = {
  baseURL: '/api',
  adapter: 'fetch',
  timeout: 10_000,
  // Unlike the default, does not pass off text such as HTML as data.
  transformResponse: (text: string): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  },
};

/** The auth routes use the refresh cookie instead. */
export function attachAccessToken(
  config: InternalAxiosRequestConfig,
): InternalAxiosRequestConfig {
  const session = sessionIn(getAuthState());
  if (session && !config.url?.startsWith('auth/')) {
    config.headers.set('Authorization', `Bearer ${session.accessToken}`);
  }
  return config;
}
