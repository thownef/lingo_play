import { createBrowserRouter, type RouteObject } from 'react-router';
import { GuestRoute } from '@/routes/GuestRoute';
import { authRoutes } from '@/routes/modules/auth';
import { homeRoutes } from '@/routes/modules/home';
import { PrivateRoute } from '@/routes/PrivateRoute';
import { AuthProvider } from '@/shared/providers/AuthProvider';
import { NotFound } from '@/static-pages/NotFound';

export const routes: RouteObject[] = [
  {
    element: <AuthProvider />,
    children: [
      { element: <PrivateRoute />, children: [...homeRoutes] },
      { element: <GuestRoute />, children: [...authRoutes] },
    ],
  },
  { path: '*', element: <NotFound /> },
];

export const createRouter = () => createBrowserRouter(routes);
