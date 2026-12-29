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

export type ApiErrorBody = {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  path: string;
  timestamp: string;
};

type ErrorInfo = Pick<
  ApiErrorBody,
  'statusCode' | 'code' | 'message' | 'details'
>;

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  constructor(private readonly httpAdapter: AbstractHttpAdapter) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const response = http.getResponse<ServerResponse>();

    if (!(exception instanceof HttpException)) {
      this.logUnexpected(exception);
    }

    if (this.httpAdapter.isHeadersSent(response)) {
      // Nothing more can be written. Abort an unfinished response, so the
      // client neither hangs nor takes a partial body for a complete one.
      if (!response.writableEnded) {
        response.destroy();
      }
      return;
    }

    const url = String(this.httpAdapter.getRequestUrl(http.getRequest()));
    // The query string may carry tokens, so it is never echoed back.
    const path = url.split('?', 1)[0] ?? url;
    const { statusCode, code, message, details } = toErrorInfo(exception);
    const body: ApiErrorBody = {
      statusCode,
      code,
      // Nest's "Cannot GET <url>" message repeats the full URL.
      message: message.replace(url, () => path),
      ...(details !== undefined && { details }),
      path,
      timestamp: new Date().toISOString(),
    };

    this.httpAdapter.reply(response, body, statusCode);
  }

  private logUnexpected(exception: unknown): void {
    if (exception instanceof Error) {
      this.logger.error(exception.message, exception.stack);
    } else {
      this.logger.error('Non-error value thrown', inspect(exception));
    }
  }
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
