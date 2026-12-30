import { useState } from 'react';
import { AuthStatus } from '@/shared/core/enum';
import { useAuth } from '@/shared/providers/AuthProvider';

export function AuthPending() {
  const { state, retry } = useAuth();
  const [retried, setRetried] = useState(false);
  const failed = state.status === AuthStatus.UNAVAILABLE;

  function handleRetry() {
    setRetried(true);
    retry();
  }

  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-3xl font-bold text-slate-900">Lingo Play</h1>
      {/* One element for every state, so that a change is announced. */}
      <p
        role="status"
        className={`mt-6 rounded-lg px-4 py-3 ${
          failed ? 'bg-red-100 text-red-900' : 'bg-slate-100 text-slate-700'
        }`}
      >
        {failed
          ? 'Chưa kiểm tra được đăng nhập. Vui lòng thử lại sau ít phút.'
          : 'Đang tải…'}
      </p>
      {/* Stays during a retry, and is not `disabled`: either loses the focus.
          retry() itself ignores a second press. */}
      {(failed || retried) && (
        <button
          type="button"
          onClick={handleRetry}
          aria-disabled={!failed}
          className="mt-6 rounded-lg bg-slate-900 px-4 py-2 text-white outline-offset-2 outline-slate-900 focus-visible:outline-2 aria-disabled:cursor-not-allowed aria-disabled:bg-slate-600"
        >
          Thử lại
        </button>
      )}
    </main>
  );
}
