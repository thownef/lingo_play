import { execFileSync } from 'node:child_process';

jest.mock('node:child_process', () => ({ execFileSync: jest.fn() }));

type TestDatabase = {
  (): void;
  toTestDatabaseUrl: (url: string) => string;
};

const globalSetup = jest.requireActual<TestDatabase>('./test-database');
const { toTestDatabaseUrl } = globalSetup;

const server = 'postgresql://u:p@localhost:5432';

describe('toTestDatabaseUrl', () => {
  it.each([
    ['a plain name', '/app', '/app_test'],
    ['a name already ending in _test', '/app_test', '/app_test'],
    [
      'a query string',
      '/app?schema=public&sslmode=disable',
      '/app_test?schema=public&sslmode=disable',
    ],
  ])('handles %s', (_case, path, expected) => {
    expect(toTestDatabaseUrl(server + path)).toBe(server + expected);
  });

  it.each(['', '/'])('rejects a URL without a name (%j)', (path) => {
    expect(() => toTestDatabaseUrl(server + path)).toThrow(
      'DATABASE_URL must name a database',
    );
  });
});

describe('globalSetup', () => {
  const execute = jest.mocked(execFileSync);
  const original = process.env.DATABASE_URL;

  beforeEach(() => {
    execute.mockReset();
  });

  afterAll(() => {
    if (original === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = original;
    }
  });

  it('refuses a name without _test before running any command', () => {
    process.env.DATABASE_URL = `${server}/app`;

    expect(globalSetup).toThrow('ends with _test');
    expect(execute).not.toHaveBeenCalled();
  });

  it('reports why the prisma executable could not be started', () => {
    process.env.DATABASE_URL = `${server}/app_test`;
    execute.mockImplementation(() => {
      throw new Error('spawnSync prisma ENOENT');
    });

    expect(globalSetup).toThrow(
      'prisma migrate deploy failed:\nspawnSync prisma ENOENT',
    );
  });
});
