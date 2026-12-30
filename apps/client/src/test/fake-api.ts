import { vi } from 'vitest';
import type { Session } from '@/shared/store/session-store';

type Handler = (
  init: RequestInit | undefined,
) => Response | Error | Promise<Response>;

/** A fetch whose answers are chosen per path. An Error is a network failure. */
export function createFakeApi() {
  const handlers = new Map<string, Handler>();
  const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
    const handler = handlers.get(input as string);
    if (!handler) throw new Error(`Unexpected request: ${input as string}`);
    const answer = await handler(init);
    if (answer instanceof Error) throw answer;
    return answer;
  });

  return {
    fetch: fetchMock,
    on: (path: string, handler: Handler) => void handlers.set(path, handler),
    calls: (path: string) =>
      fetchMock.mock.calls.filter(([input]) => input === path),
  };
}

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

export const apiError = (status: number, code: string) =>
  json(status, { code, message: code });

/** What Vite's proxy answers when the API is down. */
export const badGateway = () => new Response('Bad Gateway', { status: 502 });

export const offline = () => new TypeError('Failed to fetch');

export const hang: Handler = (init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () =>
      reject(new DOMException('Aborted', 'AbortError')),
    );
  });

export const sessionOf = (name: string, accessToken: string): Session => ({
  accessToken,
  user: {
    id: `id-${name}`,
    email: `${name}@example.com`,
    displayName: name,
    timezone: 'Asia/Ho_Chi_Minh',
    createdAt: '2026-12-29T00:00:00.000Z',
  },
});

export const bearer = (init: RequestInit | undefined) =>
  new Headers(init?.headers).get('Authorization');
