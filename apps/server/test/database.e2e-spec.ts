import { Controller, Get, type INestApplication } from '@nestjs/common';
import { Public } from '../src/common/decorators/public.decorator';
import { Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/infrastructure/database/prisma.service';
import { createTestApp } from './support/test-app';

const events: string[] = [];

/** Test-only route with a query that is still running when the app closes. */
let slowRequestStarted: () => void = () => {};

@Public()
@Controller('test/slow')
class SlowController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async slow(): Promise<{ done: true }> {
    slowRequestStarted();
    await this.prisma.$queryRaw`SELECT pg_sleep(0.5)::text`;
    events.push('query done');
    return { done: true };
  }
}

describe('database (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let closed: boolean;
  const emails: string[] = [];

  const createUser = (email: string) => {
    emails.push(email);
    return prisma.user.create({
      data: {
        email,
        passwordHash: 'not-a-real-hash',
        displayName: 'Test',
        timezone: 'Asia/Ho_Chi_Minh',
      },
    });
  };

  beforeEach(async () => {
    app = await createTestApp({ controllers: [SlowController] });
    prisma = app.get(PrismaService);
    closed = false;
  });

  afterEach(async () => {
    if (!closed) {
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
      await app.close();
    }
  });

  it('runs on a _test database', async () => {
    const [row] = await prisma.$queryRaw<{ name: string }[]>`
      SELECT current_database() AS name`;

    expect(row?.name).toMatch(/_test$/);
  });

  it('has no timestamp column without time zone', async () => {
    const columns = await prisma.$queryRaw`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'
        AND data_type = 'timestamp without time zone'
        AND table_name <> '_prisma_migrations'`;

    expect(columns).toEqual([]);
  });

  it('names every table and column in snake_case', async () => {
    // Without @map or @@map, Prisma uses the name from the schema.
    const names = await prisma.$queryRaw`
      SELECT table_name, column_name FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (table_name ~ '[A-Z]' OR column_name ~ '[A-Z]')`;

    expect(names).toEqual([]);
  });

  it('rejects two users with one email', async () => {
    await createUser('duplicate@database.test');

    const error: unknown = await createUser('duplicate@database.test').catch(
      (reason: unknown) => reason,
    );

    expect(error).toBeInstanceOf(Prisma.PrismaClientKnownRequestError);
    expect(error).toMatchObject({ code: 'P2002' });
  });

  it('deletes sessions and tokens with their user', async () => {
    const user = await createUser('cascade@database.test');
    const expiresAt = new Date(Date.now() + 60_000);
    const session = await prisma.session.create({
      data: {
        userId: user.id,
        expiresAt,
        tokens: {
          create: { tokenHash: 'cascade-hash', expiresAt, generation: 1 },
        },
      },
    });

    await prisma.user.delete({ where: { id: user.id } });

    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    expect(
      await prisma.refreshToken.count({ where: { sessionId: session.id } }),
    ).toBe(0);
  });

  it('finishes a running request before disconnecting on close', async () => {
    await app.listen(0, '127.0.0.1');
    const url = await app.getUrl();
    const started = new Promise<void>((resolve) => {
      slowRequestStarted = resolve;
    });

    // The status alone cannot tell: the pool lets a running query finish and
    // Prisma reconnects for a later one, so assert the order itself.
    const disconnect = prisma.$disconnect.bind(prisma);
    jest.spyOn(prisma, '$disconnect').mockImplementation(() => {
      events.push('disconnect');
      return disconnect();
    });

    const response = fetch(`${url}/api/test/slow`);
    // A request that never reaches the controller would leave `started` pending.
    await Promise.race([
      started,
      response.then(({ status }) => {
        throw new Error(`Answered ${status} without reaching the controller`);
      }),
    ]);
    closed = true;
    await app.close();

    expect((await response).status).toBe(200);
    expect(events).toEqual(['query done', 'disconnect']);
  });
});
