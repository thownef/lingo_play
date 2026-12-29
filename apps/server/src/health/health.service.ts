import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../infrastructure/database/prisma.service';

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async isDatabaseReachable(timeoutMs = 2000): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), timeoutMs);
    });

    try {
      // The race also handles a query that fails after the timeout.
      const result = await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        timeout,
      ]);

      if (result === 'timeout') {
        this.logger.warn(`Database check timed out after ${timeoutMs} ms`);
        return false;
      }
      return true;
    } catch (error) {
      this.logger.warn(`Database check failed: ${describeFailure(error)}`);
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}

type DriverErrorCause = { kind?: string; originalCode?: string };

/**
 * Server messages can name the user and the database, so for errors reported
 * by the adapter only the kind and the SQLSTATE are logged. Any other error
 * comes from pg, Node or Prisma and is logged by its message, which may name
 * the host and port but not the password.
 */
function describeFailure(error: unknown): string {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const driverError = error.meta?.driverAdapterError;
    const cause: DriverErrorCause =
      driverError instanceof Error ? (driverError.cause ?? {}) : {};

    return [error.code, cause.kind, cause.originalCode]
      .filter(Boolean)
      .join(' ');
  }

  return error instanceof Error ? error.message : 'unknown error';
}
