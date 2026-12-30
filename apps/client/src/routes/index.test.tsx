import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthStatus } from '@/shared/core/enum';
import { setAuthState } from '@/shared/store/session-store';
import {
  apiError,
  createFakeApi,
  json,
  offline,
  sessionOf,
} from '@/test/fake-api';
import { routes } from '@/routes';

const REFRESH = '/api/auth/refresh';

let api: ReturnType<typeof createFakeApi>;

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  api = createFakeApi();
  vi.stubGlobal('fetch', api.fetch);
  setAuthState({ status: AuthStatus.LOADING });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('shows a Vietnamese not-found page with a way home for an unknown URL', () => {
  open('/nope');
  expect(screen.getByRole('main')).toContainElement(
    screen.getByRole('heading', { name: 'Không tìm thấy trang' }),
  );
  expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute(
    'href',
    '/',
  );
  expect(api.calls(REFRESH)).toHaveLength(0);
});

it.each([
  ['/login', 'Đăng nhập'],
  ['/register', 'Đăng ký'],
])('lets a visitor open %s', async (path, heading) => {
  api.on(REFRESH, () => apiError(401, 'INVALID_REFRESH_TOKEN'));
  const router = open(path);
  expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
  expect(router.state.location.pathname).toBe(path);
});

it('sends a visitor from / to /login', async () => {
  api.on(REFRESH, () => apiError(401, 'INVALID_REFRESH_TOKEN'));
  const router = open('/');
  expect(
    await screen.findByRole('heading', { name: 'Đăng nhập' }),
  ).toBeVisible();
  expect(router.state.location.pathname).toBe('/login');
});

it('shows the name, email and logout button at /', async () => {
  api.on(REFRESH, () => json(200, sessionOf('an', 'token')));
  open('/');
  expect(await screen.findByText('an@example.com')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Xin chào, an' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeEnabled();
});

it('offers a retry at /login when the API cannot be reached', async () => {
  api.on(REFRESH, offline);
  open('/login');
  expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeVisible();
});
