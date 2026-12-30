import { AuthStatus } from '@/shared/core/enum';

export type UserDto = {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  createdAt: string;
};

export type Session = { accessToken: string; user: UserDto };

export type AuthState =
  | { status: AuthStatus.LOADING | AuthStatus.UNAVAILABLE }
  // `loggedOut`: on request, so there is no page to come back to.
  | { status: AuthStatus.ANONYMOUS; loggedOut?: boolean }
  | { status: AuthStatus.AUTHENTICATED; session: Session };

type Listener = (next: AuthState, previous: AuthState) => void;

// In memory only, so that no script can read it from storage.
let state: AuthState = { status: AuthStatus.LOADING };
const listeners = new Set<Listener>();

export const getAuthState = () => state;

export const sessionIn = (auth: AuthState): Session | null =>
  auth.status === AuthStatus.AUTHENTICATED ? auth.session : null;

export function setAuthState(next: AuthState): void {
  const previous = state;
  state = next;
  for (const listener of listeners) listener(next, previous);
}

export function subscribeAuthState(listener: Listener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
