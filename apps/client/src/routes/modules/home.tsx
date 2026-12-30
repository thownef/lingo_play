import type { RouteObject } from 'react-router';
import { PagePath } from '@/shared/core/enum';
import { HomePage } from '@/modules/home/pages/home';

export const homeRoutes: RouteObject[] = [
  { path: PagePath.HOME, element: <HomePage /> },
];
