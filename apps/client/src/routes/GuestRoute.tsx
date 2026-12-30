import { Navigate, Outlet, useLocation } from 'react-router';
import { AuthStatus } from '@/shared/core/enum';
import { AuthPending } from '@/shared/components/AuthPending/AuthPending';
import { useAuth } from '@/shared/providers/AuthProvider';
import { safeReturnTo } from '@/shared/utils/return-to';

export function GuestRoute() {
  const { state } = useAuth();
  const location = useLocation();

  switch (state.status) {
    case AuthStatus.AUTHENTICATED: {
      // A successful login also leaves the page here.
      const from = location.state as { returnTo?: unknown } | null;
      return <Navigate to={safeReturnTo(from?.returnTo)} replace />;
    }
    case AuthStatus.ANONYMOUS:
      return <Outlet />;
    default:
      return <AuthPending />;
  }
}
