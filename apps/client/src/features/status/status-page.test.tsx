import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusPage } from './status-page';

const fetchMock = vi.fn<typeof fetch>();

const respond = (status: number) => () =>
  Promise.resolve(new Response('{}', { status }));

// Behaves like an API that accepts the request but never answers.
const hang: typeof fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () =>
      reject(new DOMException('Aborted', 'AbortError')),
    );
  });

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <StatusPage />
    </QueryClientProvider>,
  );
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

const status = () => screen.getByRole('status');

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  // Unmount first, while the fake fetch and timers are still in place.
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  onlineManager.setOnline(true);
});

describe('StatusPage', () => {
  it.each([
    [200, 'API sẵn sàng'],
    [503, 'Database không khả dụng'],
    [500, 'Không kết nối được API'],
    [502, 'Không kết nối được API'],
  ])('shows the state for HTTP %i', async (code, text) => {
    fetchMock.mockImplementation(respond(code));
    renderPage();
    expect(screen.getByRole('heading', { name: 'Lingo Play' })).toBeVisible();
    expect(screen.getByText('Đang kiểm tra…')).toBeInTheDocument();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(status()).toHaveTextContent(text);
  });

  it('asks the readiness endpoint through the proxy', async () => {
    fetchMock.mockImplementation(respond(200));
    renderPage();
    await screen.findByText('API sẵn sàng');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/health/ready');
  });

  it('shows an error when the network fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    renderPage();
    expect(
      await screen.findByText('Không kết nối được API'),
    ).toBeInTheDocument();
  });

  it('still checks a local API when the browser reports being offline', async () => {
    onlineManager.setOnline(false);
    fetchMock.mockImplementation(respond(200));
    renderPage();
    expect(await screen.findByText('API sẵn sàng')).toBeInTheDocument();
  });

  it('gives up on a request that is not answered within 5 seconds', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(hang);
    renderPage();

    await advance(4_999);
    expect(status()).toHaveTextContent('Đang kiểm tra…');

    await advance(10);
    expect(status()).toHaveTextContent('Không kết nối được API');
  });

  it('replaces a stale success when a later check fails', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(respond(200));
    renderPage();
    await advance(0);
    expect(status()).toHaveTextContent('API sẵn sàng');

    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await advance(10_010);
    expect(status()).toHaveTextContent('Không kết nối được API');
  });

  it('keeps the error while rechecking, then recovers on its own', async () => {
    vi.useFakeTimers();
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    renderPage();
    await advance(0);
    expect(status()).toHaveTextContent('Không kết nối được API');

    fetchMock.mockImplementation(hang);
    await advance(10_010);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(status()).toHaveTextContent('Không kết nối được API');

    fetchMock.mockImplementation(respond(200));
    await advance(15_000);
    expect(status()).toHaveTextContent('API sẵn sàng');
  });

  it('cancels the pending request when the page is closed', async () => {
    fetchMock.mockImplementation(hang);
    const { unmount } = renderPage();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const signal = fetchMock.mock.calls[0]?.[1]?.signal;

    unmount();

    expect(signal?.aborted).toBe(true);
  });
});
