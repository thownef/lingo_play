import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Env } from '../../config/env';
import { PrismaClient } from '../../generated/prisma/client';

const CONNECTION_TIMEOUT_MS = 2_000;
// Enforced by the server: a slow statement fails there and leaves the
// connection clean, and a session whose ROLLBACK never arrived is closed.
const STATEMENT_TIMEOUT_MS = 10_000;
const IDLE_IN_TRANSACTION_TIMEOUT_MS = 10_000;
// Last resort for a server that vanished: it only stops the client waiting.
// Prisma's own transaction timeout can queue a ROLLBACK early, so this must
// outlast the longest time the server can keep that transaction open (idle,
// statement, idle). Otherwise the pool could reuse a connection still in it.
const QUERY_TIMEOUT_MS =
  2 * IDLE_IN_TRANSACTION_TIMEOUT_MS + STATEMENT_TIMEOUT_MS + 5_000;
// Disconnecting waits for the running queries, which against a hung database
// would hold up shutdown until QUERY_TIMEOUT_MS.
const DISCONNECT_TIMEOUT_MS = 5_000;

/**
 * Connects on the first query, so the API starts while the database is down.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService<Env, true>) {
    const url = new URL(config.get('DATABASE_URL', { infer: true }));
    // pg lets options in the URL replace the ones passed here, so move them.
    const urlOptions = url.searchParams.get('options');
    url.searchParams.delete('options');

    super({
      adapter: new PrismaPg({
        connectionString: url.toString(),
        connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
        statement_timeout: STATEMENT_TIMEOUT_MS,
        idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_TIMEOUT_MS,
        query_timeout: QUERY_TIMEOUT_MS,
        // The adapter reads every timestamptz as UTC and ignores its offset,
        // so any other session timezone would shift the values. The last
        // setting wins.
        options: [urlOptions, '-c timezone=UTC'].filter(Boolean).join(' '),
      }),
    });
  }

  async onModuleDestroy(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), DISCONNECT_TIMEOUT_MS);
    });

    try {
      // The race also handles a disconnect that fails after the timeout.
      const result = await Promise.race([this.$disconnect(), timeout]);

      if (result === 'timeout') {
        this.logger.warn(
          `Database disconnect timed out after ${DISCONNECT_TIMEOUT_MS} ms`,
        );
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
