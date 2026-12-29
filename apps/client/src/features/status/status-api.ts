export type ApiStatus = 'ready' | 'database-down';

const TIMEOUT_MS = 5_000;

export async function fetchApiStatus(signal?: AbortSignal): Promise<ApiStatus> {
  // A plain timer rather than AbortSignal.timeout(), which tests cannot fake.
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);

  try {
    const response = await fetch('/api/health/ready', {
      signal: signal
        ? AbortSignal.any([signal, timeout.signal])
        : timeout.signal,
    });

    // Vite's proxy answers 502 when the API is down, so 503 is only the API's.
    if (response.status === 200) return 'ready';
    if (response.status === 503) return 'database-down';
    throw new Error(`Unexpected API response: HTTP ${response.status}`);
  } finally {
    clearTimeout(timer);
  }
}
