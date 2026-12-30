import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { Outlet, useNavigate } from 'react-router';
import { AuthStatus, PagePath } from '@/shared/core/enum';
import {
  login,
  refreshSession,
  register,
  signOut,
} from '@/shared/services/session.service';
import { logUnexpectedError } from '@/shared/utils/log-unexpected-error';
import {
  getAuthState,
  sessionIn,
  setAuthState,
  subscribeAuthState,
  type AuthState,
} from '@/shared/store/session-store';

export type LoginInput = { email: string; password: string };
export type RegisterInput = LoginInput & {
  displayName: string;
  timezone: string;
};

type Auth = {
  state: AuthState;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
};

const AuthContext = createContext<Auth | null>(null);

const actions: Omit<Auth, 'state'> = {
  login: async (input) => void (await login(input)),
  register: async (input) => void (await register(input)),
  logout: signOut,
  retry: () => {
    if (getAuthState().status !== AuthStatus.UNAVAILABLE) return;
    setAuthState({ status: AuthStatus.LOADING });
    restoreSession();
  },
};

function restoreSession(): void {
  refreshSession().catch((error: unknown) => {
    logUnexpectedError(error);
    if (getAuthState().status === AuthStatus.LOADING) {
      setAuthState({ status: AuthStatus.UNAVAILABLE });
    }
  });
}

const userIdIn = (state: AuthState) => sessionIn(state)?.user.id;

const watched = new WeakSet<QueryClient>();

/** Never unsubscribed: the user can still change on the 404 page. */
function clearCacheOnUserChange(queryClient: QueryClient): void {
  if (watched.has(queryClient)) return;
  watched.add(queryClient);
  subscribeAuthState((next, previous) => {
    if (previous.status === AuthStatus.LOADING) return;
    if (userIdIn(next) !== userIdIn(previous)) queryClient.clear();
  });
}

export function AuthProvider() {
  const state = useSyncExternalStore(subscribeAuthState, getAuthState);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => clearCacheOnUserChange(queryClient), [queryClient]);

  useEffect(() => {
    if (getAuthState().status === AuthStatus.LOADING) restoreSession();
  }, []);

  useEffect(
    () =>
      subscribeAuthState((next, previous) => {
        const before = userIdIn(previous);
        const after = userIdIn(next);
        // Another tab signed in as someone else.
        if (before && after && before !== after) {
          void navigate(PagePath.HOME, { replace: true });
        }
      }),
    [navigate],
  );

  const auth = useMemo(() => ({ state, ...actions }), [state]);

  return (
    <AuthContext value={auth}>
      <Outlet />
    </AuthContext>
  );
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth() needs an AuthProvider above it');
  return auth;
}
