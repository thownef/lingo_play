import {
  ApiError,
  NetworkError,
  SessionChangedError,
} from '@/shared/utils/api-error';

/** Logs bugs only, and never form values. */
export function logUnexpectedError(error: unknown): void {
  const expected =
    error instanceof ApiError ||
    error instanceof NetworkError ||
    error instanceof SessionChangedError;
  if (!expected) console.error(error);
}
