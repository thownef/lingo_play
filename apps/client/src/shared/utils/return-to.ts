import { PagePath } from '@/shared/core/enum';

/** Prevents open redirects: only paths inside this app are allowed. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return PagePath.HOME;

  const { origin } = window.location;
  let url: URL;
  try {
    // Not URL.parse(), which older browsers lack.
    url = new URL(value, origin);
  } catch {
    return PagePath.HOME;
  }
  if (url.origin !== origin) return PagePath.HOME;

  const path = url.pathname + url.search + url.hash;
  // `/..//evil.com` is internal until its dots are resolved.
  return path.startsWith('//') ? PagePath.HOME : path;
}
