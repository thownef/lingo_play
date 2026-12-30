import type { RouteObject } from 'react-router';
import { PagePath } from '@/shared/core/enum';
import { LoginPage } from '@/modules/auth/pages/login';
import { RegisterPage } from '@/modules/auth/pages/register';

export const authRoutes: RouteObject[] = [
  { path: PagePath.LOGIN, element: <LoginPage /> },
  { path: PagePath.REGISTER, element: <RegisterPage /> },
];
