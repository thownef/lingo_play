import { validateEnv } from './env';

const url = 'postgresql://u:secret@localhost:5432/db';

describe('validateEnv', () => {
  it('applies defaults and coerces PORT', () => {
    expect(validateEnv({ DATABASE_URL: url })).toEqual({
      NODE_ENV: 'development',
      PORT: 3001,
      DATABASE_URL: url,
    });
    expect(validateEnv({ DATABASE_URL: url, PORT: '4000' }).PORT).toBe(4000);
  });

  it('accepts the postgres protocol alias', () => {
    const alias = 'postgres://u:secret@localhost:5432/db';

    expect(validateEnv({ DATABASE_URL: alias }).DATABASE_URL).toBe(alias);
  });

  it('names a missing DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it.each(['0', '65536', 'abc', ''])('rejects PORT=%s', (PORT) => {
    expect(() => validateEnv({ DATABASE_URL: url, PORT })).toThrow(/PORT/);
  });

  it.each(['NODE_ENV', 'DATABASE_URL'])('rejects an empty %s', (name) => {
    expect(() => validateEnv({ DATABASE_URL: url, [name]: '' })).toThrow(name);
  });

  it('rejects a non-PostgreSQL URL without leaking it', () => {
    const run = () =>
      validateEnv({ DATABASE_URL: 'mysql://u:secret@localhost/db' });

    expect(run).toThrow(/DATABASE_URL/);
    expect(run).not.toThrow(/secret/);
  });

  it('does not echo any rejected value', () => {
    const run = () =>
      validateEnv({
        NODE_ENV: 'secret-env',
        PORT: 'secret-port',
        DATABASE_URL: 'secret-url',
      });

    expect(run).toThrow(
      'Invalid environment variables: NODE_ENV, PORT, DATABASE_URL',
    );
    expect(run).not.toThrow(/secret/);
  });
});
