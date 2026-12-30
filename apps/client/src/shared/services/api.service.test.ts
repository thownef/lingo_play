import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStatus } from '@/shared/core/enum';
import {
  getAuthState,
  setAuthState,
  type Session,
} from '@/shared/store/session-store';
import {
  apiError,
  badGateway,
  bearer,
  createFakeApi,
  hang,
  json,
  offline,
  sessionOf,
} from '@/test/fake-api';
import {
  ApiError,
  NetworkError,
  SessionChangedError,
} from '@/shared/utils/api-error';
import { ApiService } from './api.service';
import { login, refreshSession, signOut } from './session.service';

const REFRESH = '/api/auth/refresh';
const LOGIN = '/api/auth/login';
const LOGOUT = '/api/auth/logout';

const old = sessionOf('an', 'old');
const fresh = sessionOf('an', 'fresh');
const other = sessionOf('binh', 'other');

let api: ReturnType<typeof createFakeApi>;

const signedInAs = (session: Session) =>
  setAuthState({ status: AuthStatus.AUTHENTICATED, session });

const current = () => {
  const state = getAuthState();
  return state.status === 'authenticated' ? state.session : state.status;
};

const accepts = (token: string) => (init: RequestInit | undefined) =>
  bearer(init) === `Bearer ${token}`
    ? json(200, { ok: true })
    : apiError(401, 'UNAUTHORIZED');

function deferred() {
  let send!: (response: Response) => void;
  const response = new Promise<Response>((resolve) => (send = resolve));
  return { handler: () => response, send };
}

beforeEach(() => {
  api = createFakeApi();
  vi.stubGlobal('fetch', api.fetch);
  signedInAs(old);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'locks');
  setAuthState({ status: AuthStatus.LOADING });
});

describe('ApiService', () => {
  it('sends the access token and returns the body', async () => {
    api.on('/api/a', accepts('old'));
    await expect(ApiService.get('a')).resolves.toEqual({ ok: true });
    expect(api.calls(REFRESH)).toHaveLength(0);
  });

  it('sends the token of the user who made the call', async () => {
    api.on('/api/a', accepts('old'));
    const request = ApiService.get('a');
    signedInAs(other);
    await expect(request).rejects.toBeInstanceOf(SessionChangedError);
    expect(bearer(api.calls('/api/a')[0]?.[1])).toBe('Bearer old');
  });

  it('labels a JSON body and keeps the headers of the caller', async () => {
    api.on('/api/a', () => new Response(null, { status: 204 }));
    await expect(
      ApiService.post('a', { word: 'từ' }, { headers: { 'X-Test': '1' } }),
    ).resolves.toBeUndefined();
    const init = api.calls('/api/a')[0]?.[1];
    const headers = new Headers(init?.headers);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"word":"từ"}');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-Test')).toBe('1');
  });

  it('exposes the status, code and details of an API error', async () => {
    const details = [{ path: 'email', message: 'Invalid' }];
    api.on('/api/a', () =>
      json(400, {
        code: 'VALIDATION_ERROR',
        message: 'Bad',
        details,
      }),
    );
    const error = await ApiService.get('a').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
      details,
    });
  });

  it.each([
    [502, () => badGateway()],
    [200, () => new Response('<html>')],
  ])('reports a %i answer that is not JSON', async (status, handler) => {
    api.on('/api/a', handler);
    await expect(ApiService.get('a')).rejects.toMatchObject({
      name: 'ApiError',
      status,
      code: 'UNEXPECTED_RESPONSE',
    });
  });

  it('refreshes once for several 401 responses and resends each once', async () => {
    for (const path of ['/api/a', '/api/b', '/api/c'])
      api.on(path, accepts('fresh'));
    api.on(REFRESH, () => json(200, fresh));

    await Promise.all(['a', 'b', 'c'].map((p) => ApiService.get(p)));

    expect(api.calls(REFRESH)).toHaveLength(1);
    expect(api.calls('/api/a')).toHaveLength(2);
    expect(api.calls('/api/b')).toHaveLength(2);
    expect(api.calls('/api/c')).toHaveLength(2);
    expect(current()).toEqual(fresh);
  });

  it('uses the newer token when another caller refreshed in the meantime', async () => {
    const slow = deferred();
    api.on('/api/a', (init) =>
      bearer(init) === 'Bearer old' ? slow.handler() : accepts('fresh')(init),
    );
    const request = ApiService.get('a');
    signedInAs(fresh);
    slow.send(apiError(401, 'UNAUTHORIZED'));

    await expect(request).resolves.toEqual({ ok: true });
    expect(api.calls(REFRESH)).toHaveLength(0);
  });

  it('does not loop when the resent request is 401 again', async () => {
    api.on('/api/a', () => apiError(401, 'UNAUTHORIZED'));
    api.on(REFRESH, () => json(200, fresh));
    await expect(ApiService.get('a')).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    expect(api.calls('/api/a')).toHaveLength(2);
    expect(api.calls(REFRESH)).toHaveLength(1);
  });

  it('does not refresh for another kind of 401', async () => {
    api.on('/api/a', () => apiError(401, 'INVALID_CREDENTIALS'));
    await expect(ApiService.get('a')).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(api.calls(REFRESH)).toHaveLength(0);
  });

  it('drops the request when the refresh returns another user', async () => {
    api.on('/api/a', () => apiError(401, 'UNAUTHORIZED'));
    api.on(REFRESH, () => json(200, other));
    await expect(ApiService.get('a')).rejects.toBeInstanceOf(
      SessionChangedError,
    );
    expect(api.calls('/api/a')).toHaveLength(1);
    expect(current()).toEqual(other);
  });

  it('drops an answer that arrives after the user changed', async () => {
    const slow = deferred();
    api.on('/api/a', slow.handler);
    const request = ApiService.get('a');
    signedInAs(other);
    slow.send(json(200, { secret: 'of an' }));
    await expect(request).rejects.toBeInstanceOf(SessionChangedError);
  });

  it('does not refresh for a 401 that arrives after signing out', async () => {
    const slow = deferred();
    api.on('/api/a', slow.handler);
    const request = ApiService.get('a');
    setAuthState({ status: AuthStatus.ANONYMOUS });
    slow.send(apiError(401, 'UNAUTHORIZED'));
    await expect(request).rejects.toBeInstanceOf(SessionChangedError);
    expect(api.calls(REFRESH)).toHaveLength(0);
  });

  it('signs out when the refresh is refused', async () => {
    api.on('/api/a', () => apiError(401, 'UNAUTHORIZED'));
    api.on(REFRESH, () => apiError(401, 'INVALID_REFRESH_TOKEN'));
    await expect(ApiService.get('a')).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    expect(api.calls('/api/a')).toHaveLength(1);
    expect(current()).toBe(AuthStatus.ANONYMOUS);
  });

  it.each([
    ['429', () => apiError(429, 'TOO_MANY_REQUESTS')],
    ['500', () => apiError(500, 'INTERNAL_ERROR')],
    ['502', badGateway],
    ['a 401 that is not from the API', () => new Response('', { status: 401 })],
    ['an unknown body', () => json(200, {})],
    ['network error', offline],
  ])('stays signed in when refresh fails with %s', async (_name, answer) => {
    api.on('/api/a', () => apiError(401, 'UNAUTHORIZED'));
    api.on(REFRESH, answer);
    await expect(ApiService.get('a')).rejects.toThrow();
    expect(api.calls('/api/a')).toHaveLength(1);
    expect(current()).toEqual(old);

    // The failed refresh is not remembered.
    api.on('/api/a', accepts('fresh'));
    api.on(REFRESH, () => json(200, fresh));
    await expect(ApiService.get('a')).resolves.toEqual({ ok: true });
  });
});

describe('timeouts and aborts', () => {
  it('turns a network failure into a NetworkError', async () => {
    api.on('/api/a', offline);
    await expect(ApiService.get('a')).rejects.toBeInstanceOf(NetworkError);
  });

  it('gives up after 10 seconds', async () => {
    vi.useFakeTimers();
    api.on('/api/a', hang);
    const settled = vi.fn();
    const request = ApiService.get('a').catch((e: unknown) => {
      settled();
      return e;
    });
    await vi.advanceTimersByTimeAsync(9_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await request).toBeInstanceOf(NetworkError);
  });

  it('gives up on a refresh after 5 seconds', async () => {
    vi.useFakeTimers();
    api.on(REFRESH, hang);
    const settled = vi.fn();
    const refresh = refreshSession().catch((e: unknown) => {
      settled();
      return e;
    });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await refresh).toBeInstanceOf(NetworkError);
  });

  it('times out and aborts in a browser without AbortSignal.any', async () => {
    vi.useFakeTimers();
    vi.spyOn(AbortSignal, 'any').mockImplementation(() => {
      throw new TypeError('AbortSignal.any is not a function');
    });
    api.on('/api/a', hang);
    const controller = new AbortController();
    const { signal } = controller;
    const slow = ApiService.get('a', { signal }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await slow).toBeInstanceOf(NetworkError);

    const aborted = ApiService.get('a', { signal }).catch((e: unknown) => e);
    controller.abort();
    expect(await aborted).toBe(signal.reason);
  });

  it('does not wait for an answer when the signal is already aborted', async () => {
    api.on('/api/a', (init) => {
      init?.signal?.throwIfAborted();
      return json(200, {});
    });
    await expect(
      ApiService.get('a', { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('passes on an abort by the caller as an abort', async () => {
    api.on('/api/a', hang);
    const controller = new AbortController();
    const request = ApiService.get('a', { signal: controller.signal });
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('lets one caller stop waiting without cancelling the shared refresh', async () => {
    const refresh = deferred();
    api.on('/api/a', accepts('fresh'));
    api.on('/api/b', accepts('fresh'));
    api.on(REFRESH, refresh.handler);
    const controller = new AbortController();
    const aborted = ApiService.get('a', { signal: controller.signal });
    const kept = ApiService.get('b');
    await vi.waitFor(() => expect(api.calls(REFRESH)).toHaveLength(1));

    controller.abort();
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    refresh.send(json(200, fresh));
    await expect(kept).resolves.toEqual({ ok: true });
    expect(api.calls('/api/a')).toHaveLength(1);
  });
});

describe('signing in and out', () => {
  const input = { email: 'an@example.com', password: 'mat-khau-rat-dai' };

  it.each(['INVALID_CREDENTIALS', 'UNAUTHORIZED'])(
    'does not refresh or resend a login refused with %s',
    async (code) => {
      setAuthState({ status: AuthStatus.ANONYMOUS });
      api.on(LOGIN, () => apiError(401, code));
      await expect(login(input)).rejects.toMatchObject({ code });
      expect(api.fetch).toHaveBeenCalledTimes(1);
      expect(current()).toBe(AuthStatus.ANONYMOUS);
    },
  );

  it.each([offline, () => apiError(500, 'INTERNAL_ERROR'), badGateway])(
    'keeps the password out of the error of a failed login',
    async (answer) => {
      api.on(LOGIN, answer);
      const error = await login(input).catch((e: unknown) => e);
      expect(inspect(error, { depth: null, showHidden: true })).not.toContain(
        input.password,
      );
    },
  );

  it('sends no access token to the auth routes', async () => {
    api.on(LOGOUT, () => new Response(null, { status: 204 }));
    await signOut();
    expect(bearer(api.calls(LOGOUT)[0]?.[1])).toBeNull();
  });

  it('keeps the session when logout fails', async () => {
    api.on(LOGOUT, offline);
    await expect(signOut()).rejects.toBeInstanceOf(NetworkError);
    expect(current()).toEqual(old);
  });

  /** One holder at a time; the signal ends the wait only, as in browsers. */
  function installFakeLocks() {
    let tail: Promise<unknown> = Promise.resolve();
    const request = (
      _name: string,
      { signal }: { signal?: AbortSignal },
      work: () => Promise<unknown>,
    ) =>
      new Promise((resolve, reject) => {
        const stop = () => reject(signal?.reason as Error);
        signal?.addEventListener('abort', stop);
        tail = tail.then(async () => {
          if (signal?.aborted) return;
          signal?.removeEventListener('abort', stop);
          await work().then(resolve, reject);
        });
      });
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request },
    });
  }

  /** Takes the lock as another tab would. Returns its release. */
  function holdLockInAnotherTab() {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    void navigator.locks.request('lingo-play:auth', {}, () => held);
    return release;
  }

  const loggedOut = () => new Response(null, { status: 204 });

  describe.each([
    ['with Web Locks', installFakeLocks],
    ['without Web Locks', () => undefined],
  ])('%s', (_name, prepare) => {
    beforeEach(prepare);

    it('never overlaps refresh, login and logout', async () => {
      const refresh = deferred();
      const logout = deferred();
      api.on(REFRESH, refresh.handler);
      api.on(LOGOUT, logout.handler);
      api.on(LOGIN, () => json(200, other));

      const all = [refreshSession(), signOut(), login(input)];
      await vi.waitFor(() => expect(api.calls(REFRESH)).toHaveLength(1));
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(api.fetch).toHaveBeenCalledTimes(1);

      refresh.send(json(200, fresh));
      await vi.waitFor(() => expect(api.calls(LOGOUT)).toHaveLength(1));
      expect(api.calls(LOGIN)).toHaveLength(0);

      logout.send(loggedOut());
      await Promise.all(all);
      expect(current()).toEqual(other);
    });

    it('stays signed out when a refresh was running at logout', async () => {
      const refresh = deferred();
      api.on(REFRESH, refresh.handler);
      api.on(LOGOUT, loggedOut);
      const refreshed = refreshSession();
      const out = signOut();
      await new Promise((resolve) => setTimeout(resolve, 10));
      refresh.send(json(200, fresh));
      await Promise.all([refreshed, out]);
      expect(getAuthState()).toEqual({
        status: AuthStatus.ANONYMOUS,
        loggedOut: true,
      });
    });

    it('stays signed out when a refresh is queued behind the logout', async () => {
      const logout = deferred();
      api.on(LOGOUT, logout.handler);
      api.on(REFRESH, () => apiError(401, 'INVALID_REFRESH_TOKEN'));
      const out = signOut();
      const refreshed = refreshSession();
      await vi.waitFor(() => expect(api.calls(LOGOUT)).toHaveLength(1));
      logout.send(loggedOut());
      await out;
      await expect(refreshed).resolves.toBeNull();
      expect(getAuthState()).toEqual({
        status: AuthStatus.ANONYMOUS,
        loggedOut: true,
      });
    });

    it('does not sign out a user who took over before the logout began', async () => {
      const refresh = deferred();
      api.on(REFRESH, refresh.handler);
      api.on(LOGOUT, loggedOut);
      const refreshed = refreshSession();
      const out = signOut();
      refresh.send(json(200, other));
      await refreshed;
      await expect(out).rejects.toBeInstanceOf(SessionChangedError);
      expect(api.calls(LOGOUT)).toHaveLength(0);
      expect(current()).toEqual(other);
    });

    it('sends no logout when the refresh before it ended the session', async () => {
      const refresh = deferred();
      api.on(REFRESH, refresh.handler);
      const refreshed = refreshSession();
      const out = signOut();
      refresh.send(apiError(401, 'INVALID_REFRESH_TOKEN'));
      await Promise.all([refreshed, out]);
      expect(api.calls(LOGOUT)).toHaveLength(0);
      expect(getAuthState()).toEqual({
        status: AuthStatus.ANONYMOUS,
        loggedOut: true,
      });
    });

    it.each([
      ['refresh', REFRESH, () => refreshSession()],
      ['login', LOGIN, () => login(input)],
      ['logout', LOGOUT, () => signOut()],
    ])('lets the next one start when %s hangs', async (_name, path, act) => {
      vi.useFakeTimers();
      api.on(path, hang);
      const failed = act().catch((e: unknown) => e);
      if (path !== LOGIN) api.on(LOGIN, () => json(200, other));
      const next = login(input).catch((e: unknown) => e);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await failed).toBeInstanceOf(NetworkError);
      expect(api.calls(LOGIN)).toHaveLength(path === LOGIN ? 2 : 1);
      await vi.advanceTimersByTimeAsync(10_000);
      await next;
    });
  });

  it('waits for the lock held by another tab', async () => {
    installFakeLocks();
    const release = holdLockInAnotherTab();
    api.on(REFRESH, () => json(200, fresh));
    const refreshed = refreshSession();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(api.calls(REFRESH)).toHaveLength(0);

    release();
    await expect(refreshed).resolves.toEqual(fresh);
  });

  it('stops waiting when another tab keeps the lock', async () => {
    vi.useFakeTimers();
    installFakeLocks();
    const release = holdLockInAnotherTab();
    const failed = signOut().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await failed).toBeInstanceOf(NetworkError);

    // The abandoned logout must not run later on.
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.fetch).not.toHaveBeenCalled();
    expect(current()).toEqual(old);
  });

  it('does not count the wait against the request that follows', async () => {
    vi.useFakeTimers();
    installFakeLocks();
    const release = holdLockInAnotherTab();
    const logout = deferred();
    api.on(LOGOUT, logout.handler);
    const out = signOut();
    await vi.advanceTimersByTimeAsync(14_000);
    release();
    await vi.advanceTimersByTimeAsync(9_000);
    expect(api.calls(LOGOUT)[0]?.[1]?.signal?.aborted).toBe(false);
    logout.send(loggedOut());
    await out;
    expect(current()).toBe(AuthStatus.ANONYMOUS);
  });
});
