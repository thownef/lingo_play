import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Env } from '../../config/env';
import { PrismaClient } from '../../generated/prisma/client';

const POOL_SIZE = 10;
const CONNECTION_TIMEOUT_MS = 2_000;
const TRANSACTION_MAX_WAIT_MS = 2_000;
const TRANSACTION_TIMEOUT_MS = 5_000;
const STATEMENT_TIMEOUT_MS = 10_000;
const IDLE_IN_TRANSACTION_TIMEOUT_MS = 10_000;
const QUERY_TIMEOUT_MS =
  2 * IDLE_IN_TRANSACTION_TIMEOUT_MS + STATEMENT_TIMEOUT_MS + 5_000;
const DISCONNECT_TIMEOUT_MS = 5_000;
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnApplicationShutdown
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService<Env, true>) {
    const url = new URL(config.get('DATABASE_URL', { infer: true }));
    // Options in the URL would replace the ones below.
    const urlOptions = url.searchParams.get('options');
    url.searchParams.delete('options');

    super({
      adapter: new PrismaPg({
        connectionString: url.toString(),
        max: POOL_SIZE,
        connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
        statement_timeout: STATEMENT_TIMEOUT_MS,
        idle_in_transaction_session_timeout: IDLE_IN_TRANSACTION_TIMEOUT_MS,
        query_timeout: QUERY_TIMEOUT_MS,
        // The adapter reads every timestamptz as UTC. The last setting wins.
        options: [urlOptions, '-c timezone=UTC'].filter(Boolean).join(' '),
      }),
      transactionOptions: {
        maxWait: TRANSACTION_MAX_WAIT_MS,
        timeout: TRANSACTION_TIMEOUT_MS,
      },
    });
  }

  // Not onModuleDestroy, which runs while requests still need the database.
  async onApplicationShutdown(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), DISCONNECT_TIMEOUT_MS);
    });

    try {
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
