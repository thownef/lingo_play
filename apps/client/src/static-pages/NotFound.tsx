import { Link } from 'react-router';
import { PagePath } from '@/shared/core/enum';

export function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-slate-900">
        Không tìm thấy trang
      </h1>
      <Link to={PagePath.HOME} className="mt-6 inline-block underline">
        Về trang chủ
      </Link>
    </main>
  );
}
