import { createBrowserRouter, Link, type RouteObject } from 'react-router';
import { StatusPage } from '../features/status/status-page';

export const routes: RouteObject[] = [
  { path: '/', element: <StatusPage /> },
  {
    path: '*',
    element: (
      <main className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">
          Không tìm thấy trang
        </h1>
        <Link to="/" className="mt-6 inline-block underline">
          Về trang chủ
        </Link>
      </main>
    ),
  },
];

export const createRouter = () => createBrowserRouter(routes);
