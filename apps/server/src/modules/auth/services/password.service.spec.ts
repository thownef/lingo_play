import * as argon2 from '@node-rs/argon2';
import { PasswordService } from './password.service';

jest.mock('@node-rs/argon2', () => {
  const actual =
    jest.requireActual<typeof import('@node-rs/argon2')>('@node-rs/argon2');
  return { ...actual, verify: jest.fn(actual.verify) };
});

const argon2id = /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/;

describe('PasswordService', () => {
  const passwords = new PasswordService();
  const verify = jest.mocked(argon2.verify);

  beforeEach(() => {
    verify.mockClear();
  });

  it('stores argon2id with the chosen cost', async () => {
    expect(await passwords.hash('correct horse battery')).toMatch(argon2id);
  });

  it('accepts only the right password', async () => {
    const hash = await passwords.hash('correct horse battery');

    expect(await passwords.verify(hash, 'correct horse battery')).toBe(true);
    expect(await passwords.verify(hash, 'correct horse batterY')).toBe(false);
  });

  it('accepts NFC and NFD forms of one password', async () => {
    const password = 'mật khẩu tiếng Việt';
    expect(password.normalize('NFC')).not.toBe(password.normalize('NFD'));

    const fromNfc = await passwords.hash(password.normalize('NFC'));
    const fromNfd = await passwords.hash(password.normalize('NFD'));

    expect(await passwords.verify(fromNfc, password.normalize('NFD'))).toBe(
      true,
    );
    expect(await passwords.verify(fromNfd, password.normalize('NFC'))).toBe(
      true,
    );
  });

  it('returns false, after real work, when there is no hash', async () => {
    expect(await passwords.verify(null, 'correct horse battery')).toBe(false);

    // The same cost as a real hash, or the response time would tell.
    expect(verify).toHaveBeenCalledTimes(1);
    expect(verify.mock.calls[0]?.[0]).toMatch(argon2id);
  });
});
