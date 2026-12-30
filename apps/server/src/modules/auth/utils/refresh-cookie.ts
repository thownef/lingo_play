import type { CookieOptions, Request, Response } from 'express';
import type { IssuedToken } from '../services/session.service';

// Cookies are shared by every port of a host, so keep the name unique.
const NAME = 'lingo_refresh';
const PATTERN = new RegExp(`(?:^|;) *${NAME}=([\\w-]{43}) *(?:;|$)`);

export function readRefreshCookie(req: Request): string | undefined {
  return PATTERN.exec(req.headers.cookie ?? '')?.[1];
}

export function setRefreshCookie(
  res: Response,
  { token, expiresAt }: IssuedToken,
  secure: boolean,
): void {
  res.cookie(NAME, token, { ...options(secure), expires: expiresAt });
}

export function clearRefreshCookie(res: Response, secure: boolean): void {
  res.clearCookie(NAME, options(secure));
}

/** Must be the same to set and to clear the cookie. */
function options(secure: boolean): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'strict',
    path: '/api/auth',
    secure,
  };
}
