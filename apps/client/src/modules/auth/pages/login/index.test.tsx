import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthStatus } from '@/shared/core/enum';
import {
  apiError,
  badGateway,
  createFakeApi,
  json,
  offline,
  sessionOf,
} from '@/test/fake-api';
import { openApp } from '@/test/open-app';
import { setAuthState } from '@/shared/store/session-store';

const LOGIN = '/api/auth/login';
const PASSWORD = 'mat-khau-rat-dai';

let api: ReturnType<typeof createFakeApi>;

async function openForm(state?: unknown) {
  const router = openApp({ pathname: '/login', state });
  await screen.findByRole('heading', { name: 'Đăng nhập' });
  return { router, user: userEvent.setup() };
}

const email = () => screen.getByLabelText('Email');
const password = () => screen.getByLabelText('Mật khẩu');
const submit = () => screen.getByRole('button');

async function fillIn(user: ReturnType<typeof userEvent.setup>) {
  await user.type(email(), 'an@example.com');
  await user.type(password(), PASSWORD);
}

const sent = () =>
  api
    .calls(LOGIN)
    .map(([, init]) => JSON.parse(init?.body as string) as unknown);

beforeEach(() => {
  api = createFakeApi();
  vi.stubGlobal('fetch', api.fetch);
  setAuthState({ status: AuthStatus.LOADING });
  api.on('/api/auth/refresh', () => apiError(401, 'INVALID_REFRESH_TOKEN'));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('labels every field and sets autocomplete', async () => {
  await openForm();
  expect(email()).toHaveAttribute('autocomplete', 'email');
  expect(email()).toHaveAttribute('type', 'email');
  expect(password()).toHaveAttribute('autocomplete', 'current-password');
  expect(password()).toHaveAttribute('type', 'password');
});

it('shows field errors, sends nothing and focuses the first invalid field', async () => {
  const { user } = await openForm();
  await user.click(submit());
  expect(await screen.findByText('Hãy nhập email.')).toBeVisible();
  expect(email()).toHaveFocus();
  expect(email()).toBeInvalid();
  expect(email()).toHaveAccessibleDescription('Hãy nhập email.');
  expect(password()).toHaveAccessibleDescription('Hãy nhập mật khẩu.');

  await user.type(email(), 'an@example.com');
  expect(email()).toBeValid();
  await user.click(submit());
  await waitFor(() => expect(password()).toHaveFocus());
  expect(api.calls(LOGIN)).toHaveLength(0);
});

it('sends the normalised email and returns to the requested page', async () => {
  api.on(LOGIN, () => json(200, sessionOf('an', 'token')));
  const { router, user } = await openForm({ returnTo: '/?tab=1' });
  await user.type(email(), '  An@Example.com ');
  // Shorter than registration allows: the rule may change for old accounts.
  await user.type(password(), 'ngan{Enter}');
  expect(await screen.findByText('an@example.com')).toBeVisible();
  expect(sent()).toEqual([{ email: 'an@example.com', password: 'ngan' }]);
  expect(router.state.location).toMatchObject({
    pathname: '/',
    search: '?tab=1',
  });
});

it('sends one request when submit is pressed again, and keeps the focus', async () => {
  let answer!: (response: Response) => void;
  api.on(LOGIN, () => new Promise<Response>((resolve) => (answer = resolve)));
  const { user } = await openForm();
  await fillIn(user);
  await user.dblClick(submit());
  await user.type(password(), '{Enter}');
  await user.click(submit());
  expect(submit()).toHaveAttribute('aria-disabled', 'true');
  expect(submit()).toHaveAttribute('aria-busy', 'true');
  expect(submit()).toHaveAccessibleName('Đăng nhập');
  expect(submit()).toHaveFocus();
  expect(api.calls(LOGIN)).toHaveLength(1);

  answer(apiError(401, 'INVALID_CREDENTIALS'));
  await waitFor(() =>
    expect(submit()).toHaveAttribute('aria-disabled', 'false'),
  );
  expect(submit()).toHaveFocus();
  expect(api.calls(LOGIN)).toHaveLength(1);
});

it.each([
  [
    'INVALID_CREDENTIALS',
    () => apiError(401, 'INVALID_CREDENTIALS'),
    'Email hoặc mật khẩu không đúng.',
  ],
  [
    'TOO_MANY_REQUESTS',
    () => apiError(429, 'TOO_MANY_REQUESTS'),
    'Bạn đã thử quá nhiều lần.',
  ],
  [
    'INTERNAL_ERROR',
    () => apiError(500, 'INTERNAL_ERROR'),
    'Đã có lỗi xảy ra.',
  ],
  ['a 502 from the proxy', badGateway, 'Đã có lỗi xảy ra.'],
  ['network', offline, 'Không nhận được trả lời.'],
])(
  'explains %s in Vietnamese and keeps the email',
  async (_n, answer, text) => {
    api.on(LOGIN, answer);
    const { user } = await openForm();
    // Mounted from the start, so that screen readers announce what comes into it.
    const alert = screen.getByRole('alert');
    expect(alert).toBeEmptyDOMElement();
    await fillIn(user);
    await user.click(submit());
    await waitFor(() => expect(alert).toHaveTextContent(text));
    expect(screen.getByRole('alert')).toBe(alert);
    expect(email()).toHaveValue('an@example.com');

    api.on(LOGIN, () => json(200, sessionOf('an', 'token')));
    await user.click(submit());
    expect(await screen.findByText('an@example.com')).toBeVisible();
  },
);

it('keeps the last error until the next answer arrives', async () => {
  api.on(LOGIN, () => apiError(401, 'INVALID_CREDENTIALS'));
  const { user } = await openForm();
  await fillIn(user);
  await user.click(submit());
  const alert = screen.getByRole('alert');
  await waitFor(() => expect(alert).toHaveTextContent('không đúng'));

  let answer!: (response: Response) => void;
  api.on(LOGIN, () => new Promise<Response>((resolve) => (answer = resolve)));
  await user.click(submit());
  await waitFor(() => expect(api.calls(LOGIN)).toHaveLength(2));
  expect(alert).toHaveTextContent('không đúng');

  answer(apiError(429, 'TOO_MANY_REQUESTS'));
  await waitFor(() => expect(alert).toHaveTextContent('quá nhiều lần'));
  expect(alert).not.toHaveTextContent('không đúng');
});

it('removes the last error when a field is invalid', async () => {
  api.on(LOGIN, () => apiError(401, 'INVALID_CREDENTIALS'));
  const { user } = await openForm();
  await fillIn(user);
  await user.click(submit());
  const alert = screen.getByRole('alert');
  await waitFor(() => expect(alert).toHaveTextContent('không đúng'));

  await user.clear(password());
  await user.click(submit());
  await waitFor(() => expect(password()).toBeInvalid());
  expect(alert).toBeEmptyDOMElement();
});

it('keeps the return path on the way to registration and back', async () => {
  api.on(LOGIN, () => json(200, sessionOf('an', 'token')));
  const { router, user } = await openForm({ returnTo: '/?tab=1' });
  await user.click(screen.getByRole('link', { name: 'Đăng ký' }));
  await screen.findByRole('heading', { name: 'Đăng ký' });
  await user.click(screen.getByRole('link', { name: 'Đăng nhập' }));
  await screen.findByRole('heading', { name: 'Đăng nhập' });
  await fillIn(user);
  await user.click(submit());
  await screen.findByText('an@example.com');
  expect(router.state.location.search).toBe('?tab=1');
});
