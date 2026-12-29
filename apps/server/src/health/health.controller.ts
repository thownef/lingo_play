import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Is the process running? Never depends on the database. */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /** Can the process serve requests? */
  @Get('ready')
  async ready() {
    if (!(await this.health.isDatabaseReachable())) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database is unavailable',
      });
    }

    return { status: 'ok', checks: { database: 'up' } };
  }
}
