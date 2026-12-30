import type { AxiosRequestConfig } from 'axios';
import { ApiErrorCode } from '@/shared/core/enum';
import { axiosInstance } from '@/plugins/axios';
import { refreshSession } from '@/shared/services/session.service';
import {
  getAuthState,
  sessionIn,
  type Session,
} from '@/shared/store/session-store';
import { ApiError, SessionChangedError } from '@/shared/utils/api-error';

type Options = Pick<
  AxiosRequestConfig<unknown, unknown>,
  'params' | 'headers' | 'timeout'
> & { signal?: AbortSignal };

type Request = Options & { method: string; url: string; data?: unknown };

/** Calls the API as the current user and returns the body of the answer. */
export const ApiService = {
  get: <T>(url: string, options?: Options) =>
    request<T>({ ...options, method: 'get', url }),
  post: <T>(url: string, data?: unknown, options?: Options) =>
    request<T>({ ...options, method: 'post', url, data }),
  put: <T>(url: string, data?: unknown, options?: Options) =>
    request<T>({ ...options, method: 'put', url, data }),
  patch: <T>(url: string, data?: unknown, options?: Options) =>
    request<T>({ ...options, method: 'patch', url, data }),
  delete: <T>(url: string, options?: Options) =>
    request<T>({ ...options, method: 'delete', url }),
};

async function request<T>(config: Request): Promise<T> {
  const sender = sessionIn(getAuthState());
  if (!sender) return send<T>(config);

  try {
    return await sendAs<T>(sender, config);
  } catch (error) {
    if (!(
      error instanceof ApiError && error.code === ApiErrorCode.UNAUTHORIZED
    )) {
      throw error;
    }
    // Another caller may have refreshed since.
    const current = requireSameUser(sender);
    const session =
      current === sender
        ? await untilAborted(refreshSession(), config.signal)
        : current;
    if (!session) throw error;
    requireSameUser(sender);
    return sendAs<T>(sender, config);
  }
}

async function sendAs<T>(sender: Session, config: Request): Promise<T> {
  const body = await send<T>(config);
  // Keeps one user's data out of the next user's cache.
  requireSameUser(sender);
  return body;
}

async function send<T>(config: Request): Promise<T> {
  return (await axiosInstance.request<T>(config)).data;
}

function requireSameUser(sender: Session): Session {
  const current = sessionIn(getAuthState());
  if (current?.user.id !== sender.user.id) throw new SessionChangedError();
  return current;
}

/** Stops waiting, but not the work that others may wait for. */
function untilAborted<T>(
  work: Promise<T>,
  signal: AbortSignal | undefined,
): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason as Error);
    if (signal.aborted) stop();
    signal.addEventListener('abort', stop, { once: true });
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', stop));
  });
}
