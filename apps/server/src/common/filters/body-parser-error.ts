import { HttpException, HttpStatus } from '@nestjs/common';

const messages = new Map<unknown, string>([
  [HttpStatus.BAD_REQUEST, 'Malformed request body'],
  [HttpStatus.PAYLOAD_TOO_LARGE, 'Request body is too large'],
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'Unsupported request body encoding'],
]);

/** The parser's own messages quote what was sent. Register right after it. */
export function replaceBodyParserError(
  error: unknown,
  _request: unknown,
  _response: unknown,
  next: (error: unknown) => void,
): void {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? error.status
      : undefined;
  const message = messages.get(status);

  next(message ? new HttpException(message, status as number) : error);
}
