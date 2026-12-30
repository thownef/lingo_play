import { useState } from 'react';
import { LogoutStatus } from '@/modules/home/core/enum/logout-status.enum';
import { AuthStatus } from '@/shared/core/enum';
import { logUnexpectedError } from '@/shared/utils/log-unexpected-error';
import { useAuth } from '@/shared/providers/AuthProvider';

const MESSAGES: Record<LogoutStatus, { text: string; className: string }> = {
  [LogoutStatus.IDLE]: { text: '', className: '' },
  [LogoutStatus.PENDING]: {
    text: 'Đang đăng xuất…',
    className: 'mt-6 rounded-lg bg-slate-100 px-4 py-3 text-slate-700',
  },
  [LogoutStatus.FAILED]: {
    text: 'Chưa đăng xuất được. Vui lòng thử lại.',
    className: 'mt-6 rounded-lg bg-red-100 px-4 py-3 text-red-900',
  },
};

export function HomePage() {
  const { state, logout } = useAuth();
  const [status, setStatus] = useState<LogoutStatus>(LogoutStatus.IDLE);

  if (state.status !== AuthStatus.AUTHENTICATED) return null;
  const { user } = state.session;
  const message = MESSAGES[status];

  async function handleLogout() {
    if (status === LogoutStatus.PENDING) return;
    setStatus(LogoutStatus.PENDING);
    try {
      await logout();
    } catch (error) {
      logUnexpectedError(error);
      setStatus(LogoutStatus.FAILED);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-3xl font-bold break-words text-slate-900">
        Xin chào, {user.displayName}
      </h1>
      <p className="mt-2 break-words text-slate-700">{user.email}</p>
      {/* Mounted while empty too, so that every message is announced. */}
      <p role="status" className={message.className}>
        {message.text}
      </p>
      {/* Not `disabled`, which would drop the keyboard focus. */}
      <button
        type="button"
        onClick={() => void handleLogout()}
        aria-disabled={status === LogoutStatus.PENDING}
        className="mt-6 rounded-lg bg-slate-900 px-4 py-2 text-white outline-offset-2 outline-slate-900 focus-visible:outline-2 aria-disabled:cursor-not-allowed aria-disabled:bg-slate-600"
      >
        Đăng xuất
      </button>
    </main>
  );
}
