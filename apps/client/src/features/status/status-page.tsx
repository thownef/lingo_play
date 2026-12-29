import { useQuery } from '@tanstack/react-query';
import { fetchApiStatus, type ApiStatus } from './status-api';

type PageState = ApiStatus | 'checking' | 'unreachable';

const STATES: Record<PageState, { text: string; className: string }> = {
  checking: {
    text: 'Đang kiểm tra…',
    className: 'bg-slate-100 text-slate-700',
  },
  ready: { text: 'API sẵn sàng', className: 'bg-green-100 text-green-900' },
  'database-down': {
    text: 'Database không khả dụng',
    className: 'bg-amber-100 text-amber-900',
  },
  unreachable: {
    text: 'Không kết nối được API',
    className: 'bg-red-100 text-red-900',
  },
};

export function StatusPage() {
  const query = useQuery({
    queryKey: ['api-status'],
    queryFn: ({ signal }) => fetchApiStatus(signal),
    retry: false,
    refetchInterval: 10_000,
    // The API is local, so being offline must not pause the check.
    networkMode: 'always',
  });

  // A failed refetch keeps the previous data, so the error is checked first.
  // Without data, a refetch also goes back to pending, so the earlier failure
  // is remembered through errorUpdatedAt.
  const failed = query.isError || (query.isPending && query.errorUpdatedAt > 0);
  const state: PageState = failed ? 'unreachable' : (query.data ?? 'checking');
  const { text, className } = STATES[state];

  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-3xl font-bold text-slate-900">Lingo Play</h1>
      <p role="status" className={`mt-6 rounded-lg px-4 py-3 ${className}`}>
        {text}
      </p>
    </main>
  );
}
