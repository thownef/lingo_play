import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AuthStatus } from '@/shared/core/enum';
import {
  apiError,
  createFakeApi,
  json,
  offline,
  sessionOf,
} from '@/test/fake-api';
import { openApp } from '@/test/open-app';
import { setAuthState } from '@/shared/store/session-store';

const REGISTER = '/api/auth/register';
const PASSWORD = 'mat-khau-rat-dai';

let api: ReturnType<typeof createFakeApi>;

async function openForm() {
  openApp('/register');
  await screen.findByRole('heading', { name: 'Đăng ký' });
  return userEvent.setup();
}

const displayName = () => screen.getByLabelText('Tên hiển thị');
const email = () => screen.getByLabelText('Email');
const password = () => screen.getByLabelText('Mật khẩu');
const submit = () => screen.getByRole('button');

async function fillIn(
  user: ReturnType<typeof userEvent.setup>,
  values: { name?: string; password?: string } = {},
) {
  await user.type(displayName(), values.name ?? 'An');
  await user.type(email(), 'an@example.com');
  // Pasted, because user.type() reads some characters as commands.
  await user.click(password());
  await user.paste(values.password ?? PASSWORD);
}

const sent = () =>
  JSON.parse(api.calls(REGISTER)[0]?.[1]?.body as string) as Record<
    string,
    unknown
  >;

const stubTimeZone = (timeZone: string | undefined) => {
  const options = Intl.DateTimeFormat().resolvedOptions();
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    ...options,
    timeZone: timeZone as string,
  });
};

const invalid = (...paths: string[]) =>
  json(400, {
    code: 'VALIDATION_ERROR',
    message: 'Invalid request data',
    details: paths.map((path) => ({ path, message: 'Server wording' })),
  });

beforeEach(() => {
  api = createFakeApi();
  vi.stubGlobal('fetch', api.fetch);
  setAuthState({ status: AuthStatus.LOADING });
  api.on('/api/auth/refresh', () => apiError(401, 'INVALID_REFRESH_TOKEN'));
  api.on(REGISTER, () => json(201, sessionOf('an', 'token')));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('labels every field and sets autocomplete', async () => {
  await openForm();
  expect(displayName()).toHaveAttribute('autocomplete', 'name');
  expect(email()).toHaveAttribute('autocomplete', 'email');
  expect(password()).toHaveAttribute('autocomplete', 'new-password');
  expect(password()).toHaveAttribute('type', 'password');
  expect(password()).toHaveAccessibleDescription('Ít nhất 6 ký tự.');
});

it('shows field errors, sends nothing and focuses the first invalid field', async () => {
  const user = await openForm();
  await user.click(submit());
  await waitFor(() => expect(displayName()).toHaveFocus());
  expect(displayName()).toHaveAccessibleDescription('Hãy nhập tên hiển thị.');
  expect(email()).toHaveAccessibleDescription('Hãy nhập email.');
  expect(password()).toHaveAccessibleDescription(
    'Mật khẩu cần ít nhất 6 ký tự.',
  );
  expect(api.calls(REGISTER)).toHaveLength(0);
});

it.each([
  ['Asia/Saigon', 'Asia/Saigon'],
  [undefined, 'UTC'],
  // Some browsers report an offset, which the API refuses.
  ['+07:00', 'UTC'],
  // Reported when the system timezone is not known. It is not a valid name.
  ['Etc/Unknown', 'UTC'],
])('sends the timezone %s of the browser as %s', async (reported, expected) => {
  const user = await openForm();
  await fillIn(user, { name: '  An  ' });
  stubTimeZone(reported);
  await user.click(submit());
  expect(await screen.findByText('an@example.com')).toBeVisible();
  expect(sent()).toEqual({
    displayName: 'An',
    email: 'an@example.com',
    password: PASSWORD,
    timezone: expected,
  });
});

// The API counts the same way, with the same Zod: code points, after NFKC.
it.each([
  ['5 characters', 'a'.repeat(5), false],
  ['6 characters', 'a'.repeat(6), true],
  ['128 characters', 'a'.repeat(128), true],
  ['129 characters', 'a'.repeat(129), false],
  ['6 characters that become 3', 'e\u0302'.repeat(3), false],
  ['2 ligatures that become 6', '\uFB03'.repeat(2), true],
  ['129 characters that become 128', 'e\u0302' + 'a'.repeat(127), true],
  ['3 emoji of 2 units each', '😀'.repeat(3), false],
  ['128 emoji of 2 units each', '😀'.repeat(128), true],
])('decides on a password of %s', async (_name, value, accepted) => {
  const user = await openForm();
  await fillIn(user, { password: value });
  await user.click(submit());
  if (accepted) {
    expect(await screen.findByText('an@example.com')).toBeVisible();
  } else {
    await waitFor(() => expect(password()).toBeInvalid());
    expect(api.calls(REGISTER)).toHaveLength(0);
  }
});

it.each([
  ['blank', '   ', 'Hãy nhập tên hiển thị.'],
  ['too long', 'a'.repeat(51), 'Tên hiển thị dài tối đa 50 ký tự.'],
  ['a control character', 'A\u0000n', 'Tên hiển thị có ký tự không hợp lệ.'],
])('refuses a display name that is %s', async (_name, value, message) => {
  const user = await openForm();
  await fillIn(user);
  await user.clear(displayName());
  await user.click(displayName());
  await user.paste(value);
  await user.click(submit());
  await waitFor(() =>
    expect(displayName()).toHaveAccessibleDescription(message),
  );
  expect(api.calls(REGISTER)).toHaveLength(0);
});

it('sends one request when submit is clicked twice', async () => {
  let answer!: (response: Response) => void;
  api.on(
    REGISTER,
    () => new Promise<Response>((resolve) => (answer = resolve)),
  );
  const user = await openForm();
  await fillIn(user);
  await user.dblClick(submit());
  expect(submit()).toHaveAttribute('aria-disabled', 'true');
  answer(json(201, sessionOf('an', 'token')));
  expect(await screen.findByText('an@example.com')).toBeVisible();
  expect(api.calls(REGISTER)).toHaveLength(1);
});

it.each([
  [
    'EMAIL_TAKEN',
    () => apiError(409, 'EMAIL_TAKEN'),
    'Email này đã có tài khoản.',
  ],
  [
    'INTERNAL_ERROR',
    () => apiError(500, 'INTERNAL_ERROR'),
    'Đã có lỗi xảy ra.',
  ],
  ['network', offline, 'Không nhận được trả lời.'],
])(
  'explains %s in Vietnamese and keeps the input',
  async (_n, answer, text) => {
    api.on(REGISTER, answer);
    const user = await openForm();
    await fillIn(user);
    await user.click(submit());
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(text),
    );
    expect(displayName()).toHaveValue('An');
    expect(email()).toHaveValue('an@example.com');
  },
);

it('logs an unexpected error, without what was typed', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const bug = new TypeError('A bug');
  const user = await openForm();
  await fillIn(user);
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(
    () => {
      throw bug;
    },
  );
  await user.click(submit());
  await waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent('Đã có lỗi xảy ra.'),
  );
  // Nothing but the error, so none of the form's values.
  expect(log.mock.calls).toEqual([[bug]]);
});

it.each([
  ['an API error', () => apiError(500, 'INTERNAL_ERROR')],
  ['a network failure', offline],
])('does not log %s', async (_name, answer) => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  api.on(REGISTER, answer);
  const user = await openForm();
  await fillIn(user);
  await user.click(submit());
  await waitFor(() =>
    expect(screen.getByRole('alert')).not.toBeEmptyDOMElement(),
  );
  expect(log).not.toHaveBeenCalled();
});

it('shows server VALIDATION_ERROR details on the right field', async () => {
  api.on(REGISTER, () => invalid('password', 'email'));
  const user = await openForm();
  await fillIn(user);
  await user.click(submit());
  await waitFor(() =>
    expect(email()).toHaveAccessibleDescription('Email chưa hợp lệ.'),
  );
  expect(password()).toHaveAccessibleDescription('Mật khẩu chưa hợp lệ.');
  expect(displayName()).toBeValid();
  // The first on the page, whatever the order of the details.
  expect(email()).toHaveFocus();
  expect(screen.getByRole('alert')).toBeEmptyDOMElement();
  expect(screen.queryByText(/Server wording/)).toBeNull();

  api.on(REGISTER, () => json(201, sessionOf('an', 'token')));
  await user.click(submit());
  expect(await screen.findByText('an@example.com')).toBeVisible();
});

it.each([[['timezone']], [['']], [[]], [['timezone', 'email']]])(
  'shows a general message for VALIDATION_ERROR on %j',
  async (paths) => {
    api.on(REGISTER, () => invalid(...paths));
    const user = await openForm();
    await fillIn(user);
    await user.click(submit());
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Thông tin gửi đi chưa hợp lệ.',
      ),
    );
    if (paths.includes('email')) expect(email()).toBeInvalid();
    else expect(email()).toBeValid();
  },
);
