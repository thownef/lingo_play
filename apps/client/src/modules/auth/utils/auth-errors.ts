import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';
import { ApiErrorCode } from '@/shared/core/enum';
import { ApiError, NetworkError } from '@/shared/utils/api-error';
import { logUnexpectedError } from '@/shared/utils/log-unexpected-error';

export function authErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) {
    return 'Không nhận được trả lời. Hãy kiểm tra kết nối mạng rồi thử lại.';
  }
  switch (error instanceof ApiError && error.code) {
    case ApiErrorCode.INVALID_CREDENTIALS:
      return 'Email hoặc mật khẩu không đúng.';
    case ApiErrorCode.EMAIL_TAKEN:
      return 'Email này đã có tài khoản. Hãy đăng nhập hoặc dùng email khác.';
    case ApiErrorCode.TOO_MANY_REQUESTS:
      return 'Bạn đã thử quá nhiều lần. Vui lòng chờ ít phút rồi thử lại.';
    case ApiErrorCode.VALIDATION_ERROR:
      return 'Thông tin gửi đi chưa hợp lệ. Vui lòng kiểm tra lại.';
    default:
      return 'Đã có lỗi xảy ra. Vui lòng thử lại sau.';
  }
}

// In page order: the first invalid one gets the focus.
const FIELD_ERRORS = [
  ['displayName', 'Tên hiển thị chưa hợp lệ.'],
  ['email', 'Email chưa hợp lệ.'],
  ['password', 'Mật khẩu chưa hợp lệ.'],
] as const;

/** Shows errors on their fields. Returns the message for the whole form. */
export function showAuthError<T extends FieldValues, C, O>(
  { getValues, setError }: UseFormReturn<T, C, O>,
  error: unknown,
): string {
  logUnexpectedError(error);

  const details =
    error instanceof ApiError && error.code === ApiErrorCode.VALIDATION_ERROR
      ? (error.details ?? [])
      : [];
  const values = getValues();
  const invalid = FIELD_ERRORS.filter(
    ([field]) => field in values && details.some(({ path }) => path === field),
  );

  invalid.forEach(([field, message], index) =>
    setError(field as Path<T>, { message }, { shouldFocus: index === 0 }),
  );
  const allShown = details.every(({ path }) =>
    invalid.some(([field]) => field === path),
  );
  return invalid.length === 0 || !allShown ? authErrorMessage(error) : '';
}
