import { validateEnv } from './env';

const url = 'postgresql://u:secret@localhost:5432/db';
const jwtSecret = 'x'.repeat(32);
const valid = {
  NODE_ENV: 'test',
  DATABASE_URL: url,
  JWT_ACCESS_SECRET: jwtSecret,
};

describe('validateEnv', () => {
  it('applies defaults and coerces PORT', () => {
    expect(validateEnv(valid)).toEqual({
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: 3001,
      DATABASE_URL: url,
      JWT_ACCESS_SECRET: jwtSecret,
    });
    expect(validateEnv({ ...valid, PORT: '4000' }).PORT).toBe(4000);
  });

  it('requires NODE_ENV', () => {
    expect(() => validateEnv({ DATABASE_URL: url })).toThrow(/NODE_ENV/);
  });

  it('listens on 127.0.0.1 by default', () => {
    expect(validateEnv(valid).HOST).toBe('127.0.0.1');
    expect(validateEnv({ ...valid, HOST: '0.0.0.0' }).HOST).toBe('0.0.0.0');
  });

  it('accepts the postgres protocol alias', () => {
    const alias = 'postgres://u:secret@localhost:5432/db';

    expect(validateEnv({ ...valid, DATABASE_URL: alias }).DATABASE_URL).toBe(
      alias,
    );
  });

  it('names a missing DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it.each([undefined, '', 's'.repeat(31)])(
    'rejects JWT_ACCESS_SECRET=%s',
    (JWT_ACCESS_SECRET) => {
      expect(() => validateEnv({ ...valid, JWT_ACCESS_SECRET })).toThrow(
        'Invalid environment variables: JWT_ACCESS_SECRET',
      );
    },
  );

  it.each(['0', '65536', 'abc', ''])('rejects PORT=%s', (PORT) => {
    expect(() => validateEnv({ ...valid, PORT })).toThrow(/PORT/);
  });

  it.each(['NODE_ENV', 'HOST', 'DATABASE_URL'])(
    'rejects an empty %s',
    (name) => {
      expect(() => validateEnv({ ...valid, [name]: '' })).toThrow(name);
    },
  );

  it('rejects a non-PostgreSQL URL without leaking it', () => {
    const run = () =>
      validateEnv({
        ...valid,
        DATABASE_URL: 'mysql://u:secret@localhost/db',
      });

    expect(run).toThrow(/DATABASE_URL/);
    expect(run).not.toThrow(/secret/);
  });

  it('does not echo any rejected value', () => {
    const run = () =>
      validateEnv({
        NODE_ENV: 'secret-env',
        PORT: 'secret-port',
        DATABASE_URL: 'secret-url',
        JWT_ACCESS_SECRET: 'secret-jwt',
      });

    expect(run).toThrow(
      'Invalid environment variables: NODE_ENV, PORT, DATABASE_URL, JWT_ACCESS_SECRET',
    );
    expect(run).not.toThrow(/secret/);
  });
});
