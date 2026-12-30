import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import {
  createMemoryRouter,
  useLocation,
  type RouteObject,
} from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthStatus } from '@/shared/core/enum';
import { ApiService } from '@/shared/services/api.service';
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
import { HomePage } from '@/modules/home/pages/home';
import { AuthProvider, useAuth } from './AuthProvider';
import { GuestRoute } from '@/routes/GuestRoute';
import { PrivateRoute } from '@/routes/PrivateRoute';
import { setAuthState } from '@/shared/store/session-store';

const REFRESH = '/api/auth/refresh';
const an = sessionOf('an', 'token-an');
const binh = sessionOf('binh', 'token-binh');

let api: ReturnType<typeof createFakeApi>;

function LoginForm() {
  const auth = useAuth();
  const [error, setError] = useState('');
  const input = { email: 'an@example.com', password: 'mat-khau-rat-dai' };
  const fail = (e: unknown) => setError(String(e));
  return (
    <>
      <h1>Đăng nhập</h1>
      <button onClick={() => void auth.login(input).catch(fail)}>login</button>
      <button
        onClick={() =>
          void auth
            .register({ ...input, displayName: 'An', timezone: 'UTC' })
            .catch(fail)
        }
      >
        register
      </button>
      <p>{error}</p>
    </>
  );
}

function WordsPage() {
  const { pathname, search, hash } = useLocation();
  const [draft, setDraft] = useState('');
  const words = useQuery({
    queryKey: ['words'],
    queryFn: ({ signal }) => ApiService.get<string>('words', { signal }),
    retry: false,
    staleTime: Infinity,
  });
  return (
    <>
      <p>at {pathname + search + hash}</p>
      <p>words: {words.data}</p>
      <p>draft: {draft}</p>
      <button onClick={() => setDraft('typed')}>type</button>
      <button onClick={() => void words.refetch()}>reload</button>
    </>
  );
}

const routes: RouteObject[] = [
  {
    element: <AuthProvider />,
    children: [
      {
        element: <PrivateRoute />,
        children: [
          {
            path: '/',
            element: (
              <>
                <HomePage />
                <WordsPage />
              </>
            ),
          },
          { path: '/words', element: <WordsPage /> },
        ],
      },
      {
        element: <GuestRoute />,
        children: [{ path: '/login', element: <LoginForm /> }],
      },
    ],
  },
  { path: '/open', element: <p>open page</p> },
];

function open(path: string) {
  const queryClient = new QueryClient();
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const visited = [path];
  router.subscribe(({ location }) => visited.push(location.pathname));
  render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
  return { queryClient, router, visited };
}

const click = async (name: string) =>
  (await screen.findByRole('button', { name })).click();

beforeEach(() => {
  api = createFakeApi();
  vi.stubGlobal('fetch', api.fetch);
  setAuthState({ status: AuthStatus.LOADING });
  api.on(REFRESH, () => json(200, an));
  api.on('/api/words', (init) =>
    json(200, bearer(init)?.replace('Bearer token-', 'of ')),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'locks');
  localStorage.clear();
  sessionStorage.clear();
});

it('restores the session on load without showing the login page', async () => {
  const { visited } = open('/words?tab=1');
  expect(screen.getByRole('status')).toHaveTextContent('Đang tải…');
  expect(await screen.findByText('words: of an')).toBeVisible();
  expect(visited).not.toContain('/login');
});

it('refreshes once under StrictMode', async () => {
  open('/');
  await screen.findByText('words: of an');
  expect(api.calls(REFRESH)).toHaveLength(1);
});

it('does not refresh again after a visit to a page without auth', async () => {
  const { router } = open('/');
  await screen.findByText('words: of an');
  await router.navigate('/open');
  await screen.findByText('open page');
  await router.navigate('/');
  expect(await screen.findByText('an@example.com')).toBeVisible();
  expect(api.calls(REFRESH)).toHaveLength(1);
});

it.each([
  ['the network fails', offline],
  ['the proxy answers 502', badGateway],
  ['there were too many attempts', () => apiError(429, 'TOO_MANY_REQUESTS')],
])('shows retry, not login, when %s at startup', async (_name, answer) => {
  api.on(REFRESH, answer);
  const { visited } = open('/words');
  const retry = await screen.findByRole('button', { name: 'Thử lại' });
  const message = screen.getByRole('status');
  // Also true when the API did answer.
  expect(message).toHaveTextContent('Chưa kiểm tra được đăng nhập');
  expect(visited).not.toContain('/login');

  let answerRetry!: (response: Response) => void;
  api.on(
    REFRESH,
    () => new Promise<Response>((resolve) => (answerRetry = resolve)),
  );
  const user = userEvent.setup();
  await user.click(retry);
  await user.keyboard('{Enter}');
  // The same elements, so that focus stays and the change is announced.
  expect(retry).toHaveFocus();
  expect(retry).toHaveAttribute('aria-disabled', 'true');
  expect(screen.getByRole('status')).toBe(message);
  expect(message).toHaveTextContent('Đang tải…');
  expect(api.calls(REFRESH)).toHaveLength(2);

  answerRetry(json(200, an));
  expect(await screen.findByText('words: of an')).toBeVisible();
});

function breakLocks() {
  const bug = new TypeError('A bug');
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: () => Promise.reject(bug) },
  });
  return bug;
}

const spyOnErrorLog = () =>
  vi.spyOn(console, 'error').mockImplementation(() => undefined);

it('logs an unexpected error at startup and still shows retry', async () => {
  const log = spyOnErrorLog();
  const bug = breakLocks();
  open('/words');
  expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeVisible();
  expect(log).toHaveBeenCalledWith(bug);
});

it('logs an unexpected error on logout and still shows the failure', async () => {
  const log = spyOnErrorLog();
  open('/');
  await screen.findByText('words: of an');
  const bug = breakLocks();
  await click('Đăng xuất');
  expect(await screen.findByText(/Chưa đăng xuất được/)).toBeVisible();
  expect(log.mock.calls).toEqual([[bug]]);
});

it.each([
  ['an API error', () => apiError(500, 'INTERNAL_ERROR')],
  ['a network failure', offline],
])('does not log %s at startup or on logout', async (_name, answer) => {
  const log = spyOnErrorLog();
  api.on(REFRESH, answer);
  api.on('/api/auth/logout', answer);
  open('/');
  await screen.findByRole('button', { name: 'Thử lại' });
  api.on(REFRESH, () => json(200, an));
  await click('Thử lại');
  await click('Đăng xuất');
  await screen.findByText(/Chưa đăng xuất được/);
  expect(log).not.toHaveBeenCalled();
});

it('returns to the requested page after login, query and hash included', async () => {
  api.on(REFRESH, () => apiError(401, 'INVALID_REFRESH_TOKEN'));
  api.on('/api/auth/login', () => json(200, an));
  const { router } = open('/words?tab=1#line-3');
  await screen.findByRole('heading', { name: 'Đăng nhập' });
  expect(router.state.location).toMatchObject({
    pathname: '/login',
    search: '',
    hash: '',
  });

  await click('login');
  expect(await screen.findByText('at /words?tab=1#line-3')).toBeVisible();
});

it('goes home from /login when already signed in', async () => {
  open('/login');
  expect(await screen.findByText('an@example.com')).toBeVisible();
});

it('keeps the login form when the login is refused', async () => {
  api.on(REFRESH, () => apiError(401, 'INVALID_REFRESH_TOKEN'));
  api.on('/api/auth/login', () => apiError(401, 'INVALID_CREDENTIALS'));
  open('/login');
  await click('login');
  expect(await screen.findByText(/INVALID_CREDENTIALS/)).toBeVisible();
  expect(api.calls(REFRESH)).toHaveLength(1);
});

it.each(['login', 'register'])('clears the query cache on %s', async (name) => {
  api.on(REFRESH, () => apiError(401, 'INVALID_REFRESH_TOKEN'));
  api.on(`/api/auth/${name}`, () => json(200, an));
  const { queryClient } = open('/login');
  await screen.findByRole('button', { name });
  queryClient.setQueryData(['left-over'], 'of someone');

  await click(name);
  await screen.findByText('words: of an');
  expect(queryClient.getQueryData(['left-over'])).toBeUndefined();
});

it('goes to /login on logout and clears the cache, pending queries included', async () => {
  api.on('/api/auth/logout', () => new Response(null, { status: 204 }));
  const { queryClient, router } = open('/');
  await screen.findByText('words: of an');
  let answer!: (value: string) => void;
  const pending = queryClient
    .fetchQuery({
      queryKey: ['pending'],
      queryFn: () => new Promise<string>((resolve) => (answer = resolve)),
    })
    .catch(() => undefined);

  await click('Đăng xuất');
  await screen.findByRole('heading', { name: 'Đăng nhập' });
  answer('of an');
  await pending;

  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  expect(router.state.location.pathname).toBe('/login');
  // The next person must not be sent to the page this one was on.
  expect(router.state.location.state).toBeNull();
});

it('stays signed in when logout fails', async () => {
  api.on('/api/auth/logout', offline);
  const { queryClient } = open('/');
  await screen.findByText('words: of an');
  await click('Đăng xuất');
  expect(await screen.findByText(/Chưa đăng xuất được/)).toBeVisible();
  expect(screen.getByText('an@example.com')).toBeVisible();
  expect(queryClient.getQueryData(['words'])).toBe('of an');
  expect(screen.getByRole('button', { name: 'Đăng xuất' })).toHaveAttribute(
    'aria-disabled',
    'false',
  );
});

it('keeps focus and one live region while logging out, and sends it once', async () => {
  let answer!: (response: Response) => void;
  api.on(
    '/api/auth/logout',
    () => new Promise<Response>((resolve) => (answer = resolve)),
  );
  open('/');
  const button = await screen.findByRole('button', { name: 'Đăng xuất' });
  const message = screen.getByRole('status');
  expect(message).toBeEmptyDOMElement();

  const user = userEvent.setup();
  await user.click(button);
  await user.keyboard('{Enter}');
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(message).toHaveTextContent('Đang đăng xuất…');

  answer(badGateway());
  await waitFor(() => expect(message).toHaveTextContent('Chưa đăng xuất được'));
  expect(screen.getByRole('status')).toBe(message);
  expect(button).toHaveFocus();
  expect(api.calls('/api/auth/logout')).toHaveLength(1);
});

it('goes to /login and back when the session ends while in use', async () => {
  api.on('/api/auth/login', () => json(200, an));
  open('/words?tab=1');
  await screen.findByText('words: of an');
  api.on('/api/words', () => apiError(401, 'UNAUTHORIZED'));
  api.on(REFRESH, () => apiError(401, 'INVALID_REFRESH_TOKEN'));
  await click('reload');
  await screen.findByRole('heading', { name: 'Đăng nhập' });
  api.on('/api/words', () => json(200, 'of an'));
  await click('login');
  expect(await screen.findByText('at /words?tab=1')).toBeVisible();
});

/** The access token of An has expired, and the cookie is now Binh's. */
function switchToBinh() {
  api.on(REFRESH, () => json(200, binh));
  api.on('/api/words', (init) =>
    bearer(init) === 'Bearer token-binh'
      ? json(200, 'of binh')
      : apiError(401, 'UNAUTHORIZED'),
  );
}

it.each(['/words', '/'])(
  'starts over at home when the refresh at %s returns another user',
  async (path) => {
    const { queryClient, router } = open(path);
    await screen.findByText('words: of an');
    queryClient.setQueryData(['left-over'], 'of an');
    await click('type');
    await screen.findByText('draft: typed');

    switchToBinh();
    await click('reload');

    expect(await screen.findByText('binh@example.com')).toBeVisible();
    expect(await screen.findByText('words: of binh')).toBeVisible();
    expect(screen.queryByText('draft: typed')).toBeNull();
    expect(router.state.location.pathname).toBe('/');
    expect(queryClient.getQueryData(['left-over'])).toBeUndefined();
  },
);

it('does not log a logout that was dropped because the user changed', async () => {
  const log = spyOnErrorLog();
  open('/');
  await screen.findByText('words: of an');
  switchToBinh();
  let answer!: (response: Response) => void;
  api.on(REFRESH, () => new Promise<Response>((resolve) => (answer = resolve)));
  await click('reload');
  await waitFor(() => expect(api.calls(REFRESH)).toHaveLength(2));
  // Waits for the refresh, which then returns another user.
  await click('Đăng xuất');
  answer(json(200, binh));

  expect(await screen.findByText('words: of binh')).toBeVisible();
  expect(api.calls('/api/auth/logout')).toHaveLength(0);
  expect(log).not.toHaveBeenCalled();
});

it('clears the cache when the user changes while a page without auth is open', async () => {
  const { queryClient, router } = open('/words');
  await screen.findByText('words: of an');
  await router.navigate('/open');
  await screen.findByText('open page');
  setAuthState({ status: AuthStatus.AUTHENTICATED, session: binh });
  expect(queryClient.getQueryData(['words'])).toBeUndefined();
  expect(router.state.location.pathname).toBe('/open');
});

it('never writes tokens to localStorage or sessionStorage', async () => {
  api.on('/api/auth/logout', () => new Response(null, { status: 204 }));
  api.on('/api/auth/login', () => json(200, an));
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const { queryClient } = open('/words');
  await screen.findByText('words: of an');
  expect(
    JSON.stringify(
      queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.state),
    ),
  ).not.toContain('token-an');
  cleanup();

  open('/');
  await click('Đăng xuất');
  await click('login');
  await screen.findByText('an@example.com');

  await waitFor(() => expect(api.calls('/api/auth/login')).toHaveLength(1));
  expect(write).not.toHaveBeenCalled();
  expect(localStorage).toHaveLength(0);
  expect(sessionStorage).toHaveLength(0);
  write.mockRestore();
});

it('keeps waiting while the first refresh is not answered', () => {
  api.on(REFRESH, hang);
  open('/login');
  expect(screen.getByRole('status')).toHaveTextContent('Đang tải…');
  expect(screen.queryByRole('heading', { name: 'Đăng nhập' })).toBeNull();
});
