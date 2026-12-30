import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { AbstractHttpAdapter } from '@nestjs/core';
import type { ServerResponse } from 'node:http';
import { inspect } from 'node:util';
import { describeDatabaseError } from './database-error-log';

export type ApiErrorBody = {
  code: string;
  message: string;
  details?: unknown;
};

type ErrorInfo = ApiErrorBody & { statusCode: number };

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  constructor(private readonly httpAdapter: AbstractHttpAdapter) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<ServerResponse>();

    if (isServerError(exception)) {
      this.logServerError(exception);
    }

    if (this.httpAdapter.isHeadersSent(response)) {
      // Abort, or the client could take a partial body for a complete one.
      if (!response.writableEnded) {
        response.destroy();
      }
      return;
    }

    const url = String(this.httpAdapter.getRequestUrl(http.getRequest()));
    // The query string may carry tokens.
    const path = url.split('?', 1)[0] ?? url;
    const { statusCode, code, message, details } = toErrorInfo(exception);
    const body: ApiErrorBody = {
      code,
      // Nest's "Cannot GET <url>" message repeats the full URL.
      message: message.replace(url, () => path),
      ...(details !== undefined && { details }),
    };

    this.httpAdapter.reply(response, body, statusCode);
  }

  private logServerError(exception: unknown): void {
    if (exception instanceof Error) {
      const { message, stack } = describeDatabaseError(exception) ?? exception;
      this.logger.error(message, stack);
    } else {
      this.logger.error('Non-error value thrown', inspect(exception));
    }
  }
}

function isServerError(exception: unknown): boolean {
  return (
    !(exception instanceof HttpException) ||
    exception.getStatus() >= Number(HttpStatus.INTERNAL_SERVER_ERROR)
  );
}

function toErrorInfo(exception: unknown): ErrorInfo {
  if (!(exception instanceof HttpException)) {
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    };
  }

  const statusCode = exception.getStatus();
  const response = exception.getResponse();
  const body: { code?: unknown; message?: unknown; details?: unknown } =
    typeof response === 'string' ? { message: response } : response;

  return {
    statusCode,
    code:
      typeof body.code === 'string'
        ? body.code
        : (HttpStatus[statusCode] ?? `HTTP_${statusCode}`),
    message:
      typeof body.message === 'string' ? body.message : exception.message,
    details:
      body.details ?? (Array.isArray(body.message) ? body.message : undefined),
  };
}
