import { isAxiosError, type AxiosResponse } from 'axios';
import { HttpStatus } from '@/shared/core/enum';
import {
  ApiError,
  NetworkError,
  unexpectedResponse,
  type ErrorBody,
} from '@/shared/utils/api-error';

export function requireBody(response: AxiosResponse<unknown>): AxiosResponse {
  if (
    response.status !== HttpStatus.NO_CONTENT &&
    response.data === undefined
  ) {
    throw unexpectedResponse(response.status);
  }
  return response;
}

/** Never passes on the AxiosError, which holds the password and the token. */
export function rejectWithApiError(error: unknown): never {
  if (!isAxiosError<unknown>(error)) throw error;
  (error.config?.signal as AbortSignal | undefined)?.throwIfAborted();

  const { response } = error;
  if (!response) throw new NetworkError(error.message, { cause: error.cause });
  const { status, data } = response;
  if (!isErrorBody(data)) throw unexpectedResponse(status);
  throw new ApiError(status, data.code, data.message, data.details);
}

const isErrorBody = (body: unknown): body is ErrorBody =>
  typeof body === 'object' &&
  body !== null &&
  'code' in body &&
  typeof body.code === 'string' &&
  'message' in body &&
  typeof body.message === 'string';
