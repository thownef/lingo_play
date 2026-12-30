import { ApiErrorCode, HttpStatus } from '@/shared/core/enum';

type ErrorDetail = { path: string; message: string };
export type ErrorBody = {
  code: string;
  message: string;
  details?: ErrorDetail[];
};

export class ApiError extends Error {
  override name = 'ApiError';

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super(message);
  }
}

export class NetworkError extends Error {
  override name = 'NetworkError';
}

export class SessionChangedError extends Error {
  override name = 'SessionChangedError';

  constructor() {
    super('The signed-in user changed');
  }
}

// Without the API's error body, a 401 came from a proxy.
export const isRefusal = (error: unknown) =>
  error instanceof ApiError &&
  error.status === HttpStatus.UNAUTHORIZED &&
  error.code !== ApiErrorCode.UNEXPECTED_RESPONSE;

export const unexpectedResponse = (status: number) =>
  new ApiError(
    status,
    ApiErrorCode.UNEXPECTED_RESPONSE,
    `Unexpected API response: HTTP ${status}`,
  );
