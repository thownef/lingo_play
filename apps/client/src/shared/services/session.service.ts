import { AuthStatus, HttpStatus } from '@/shared/core/enum';
import { axiosInstance } from '@/plugins/axios';
import {
  getAuthState,
  sessionIn,
  setAuthState,
  type Session,
} from '@/shared/store/session-store';
import {
  isRefusal,
  NetworkError,
  SessionChangedError,
  unexpectedResponse,
} from '@/shared/utils/api-error';

const BASE_URL = 'auth';

// Leaves time for a retry within the API's 10-second grace period.
const REFRESH_TIMEOUT_MS = 5_000;
// Longer than any request.
const LOCK_WAIT_MS = 15_000;

let refreshing: Promise<Session | null> | undefined;

/** Concurrent callers share one request. Null means signed out. */
export function refreshSession(): Promise<Session | null> {
  refreshing ??= withAuthLock(async () => {
    try {
      return startSession(
        await post(`${BASE_URL}/refresh`, undefined, REFRESH_TIMEOUT_MS),
      );
    } catch (error) {
      if (!isRefusal(error)) throw error;
      if (getAuthState().status !== AuthStatus.ANONYMOUS) {
        setAuthState({ status: AuthStatus.ANONYMOUS });
      }
      return null;
    }
  }).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

export const login = (input: object) => signIn(`${BASE_URL}/login`, input);

export const register = (input: object) =>
  signIn(`${BASE_URL}/register`, input);

function signIn(path: string, input: object): Promise<Session> {
  return withAuthLock(async () => startSession(await post(path, input)));
}

export function signOut(): Promise<void> {
  const asked = sessionIn(getAuthState());
  return withAuthLock(async () => {
    // The user may have changed while this call waited.
    const current = sessionIn(getAuthState());
    if (current && current.user.id !== asked?.user.id) {
      throw new SessionChangedError();
    }
    if (current) await post(`${BASE_URL}/logout`);
    setAuthState({ status: AuthStatus.ANONYMOUS, loggedOut: true });
  });
}

let lastInThisTab: Promise<unknown> = Promise.resolve();

/** Tabs share one refresh cookie, so only one may change it at a time. */
async function withAuthLock<T>(work: () => Promise<T>): Promise<T> {
  if (!('locks' in navigator)) {
    // Web Locks need HTTPS or localhost. Take turns within this tab.
    const result = lastInThisTab.then(work);
    lastInThisTab = result.catch(() => undefined);
    return result;
  }

  // Ends the wait only, never a request that holds the lock.
  const wait = new AbortController();
  const timer = setTimeout(() => wait.abort(), LOCK_WAIT_MS);
  let granted = false;
  try {
    return await navigator.locks.request(
      'lingo-play:auth',
      { signal: wait.signal },
      () => {
        granted = true;
        clearTimeout(timer);
        return work();
      },
    );
  } catch (error) {
    if (granted || !wait.signal.aborted) throw error;
    throw new NetworkError('Another tab kept the session locked', {
      cause: error,
    });
  } finally {
    clearTimeout(timer);
  }
}

function startSession(body: unknown): Session {
  if (!isSession(body)) throw unexpectedResponse(HttpStatus.OK);
  setAuthState({ status: AuthStatus.AUTHENTICATED, session: body });
  return body;
}

async function post(
  path: string,
  body?: object,
  timeout?: number,
): Promise<unknown> {
  const { data } = await axiosInstance.post<unknown>(path, body, { timeout });
  return data;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isSession = (body: unknown): body is Session =>
  isObject(body) &&
  typeof body.accessToken === 'string' &&
  isObject(body.user) &&
  typeof body.user.id === 'string';
