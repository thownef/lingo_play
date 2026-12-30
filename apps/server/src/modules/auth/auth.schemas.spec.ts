import { loginSchema, registerSchema } from './auth.schemas';

const valid = {
  email: 'an@example.com',
  password: 'x'.repeat(12),
  displayName: 'An',
  timezone: 'Asia/Ho_Chi_Minh',
};

const accepts = (change: Partial<Record<keyof typeof valid, unknown>>) =>
  registerSchema.safeParse({ ...valid, ...change }).success;

describe('registerSchema', () => {
  it('trims and lowercases the email', () => {
    const email = '  An.Nguyen@Example.COM ';

    expect(registerSchema.parse({ ...valid, email }).email).toBe(
      'an.nguyen@example.com',
    );
  });

  it.each(['', 'an', 'an@', 'an@example.com\u0000'])(
    'rejects the email %j',
    (email) => {
      expect(accepts({ email })).toBe(false);
    },
  );

  it('limits the email to 254 characters', () => {
    const domain = `@${'d'.repeat(60)}.${'e'.repeat(60)}.${'f'.repeat(60)}.com`;
    const email = (length: number) =>
      'a'.repeat(length - domain.length) + domain;

    expect(accepts({ email: email(254) })).toBe(true);
    expect(accepts({ email: email(255) })).toBe(false);
  });

  it.each(['Asia/Ho_Chi_Minh', 'Asia/Saigon', 'UTC'])(
    'accepts timezone %s',
    (timezone) => {
      expect(registerSchema.parse({ ...valid, timezone }).timezone).toBe(
        timezone,
      );
    },
  );

  it.each(['+07:00', 'Mars/Base', ''])('rejects timezone %j', (timezone) => {
    expect(accepts({ timezone })).toBe(false);
  });

  it.each([
    [5, false],
    [6, true],
    [128, true],
    [129, false],
  ])('a password of %i characters: %s', (length, expected) => {
    expect(accepts({ password: 'x'.repeat(length) })).toBe(expected);
  });

  it('counts the password the same way however it is encoded', () => {
    // Each of these is one character in NFC and three in NFD.
    expect(accepts({ password: 'ế'.repeat(5).normalize('NFD') })).toBe(false);
    expect(accepts({ password: 'ế'.repeat(128).normalize('NFD') })).toBe(true);
  });

  it('trims the display name and limits it to 1–50 characters', () => {
    const displayName = `  ${'n'.repeat(50)}  `;

    expect(registerSchema.parse({ ...valid, displayName }).displayName).toBe(
      'n'.repeat(50),
    );
    expect(accepts({ displayName: 'n'.repeat(51) })).toBe(false);
    expect(accepts({ displayName: '   ' })).toBe(false);
  });

  it('rejects control characters in the display name', () => {
    // PostgreSQL cannot store NUL, which would end as a 500.
    expect(accepts({ displayName: 'A\u0000n' })).toBe(false);
  });
});

describe('loginSchema', () => {
  const accepts = (password: string) =>
    loginSchema.safeParse({ email: valid.email, password }).success;

  it('normalises the email like registration does', () => {
    const { email } = loginSchema.parse({
      email: ' AN@Example.com ',
      password: 'x',
    });

    expect(email).toBe('an@example.com');
  });

  it('accepts a password that is too short to register', () => {
    expect(accepts('')).toBe(false);
    expect(accepts('x')).toBe(true);
    expect(accepts('x'.repeat(128))).toBe(true);
    expect(accepts('x'.repeat(129))).toBe(false);
  });

  it('accepts the longest password in NFD form', () => {
    expect(accepts('ế'.repeat(128).normalize('NFD'))).toBe(true);
  });
});
