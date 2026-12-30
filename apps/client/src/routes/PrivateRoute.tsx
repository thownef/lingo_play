import { Navigate, Outlet, useLocation } from 'react-router';
import { AuthStatus, PagePath } from '@/shared/core/enum';
import { AuthPending } from '@/shared/components/AuthPending/AuthPending';
import { useAuth } from '@/shared/providers/AuthProvider';

export function PrivateRoute() {
  const { state } = useAuth();
  const { pathname, search, hash } = useLocation();

  switch (state.status) {
    case AuthStatus.AUTHENTICATED:
      // The key resets the page when another user takes over.
      return <Outlet key={state.session.user.id} />;
    case AuthStatus.ANONYMOUS:
      return (
        <Navigate
          to={PagePath.LOGIN}
          replace
          state={
            state.loggedOut ? null : { returnTo: pathname + search + hash }
          }
        />
      );
    default:
      return <AuthPending />;
  }
}
