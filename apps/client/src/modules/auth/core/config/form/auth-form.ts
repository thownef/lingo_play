import { z } from 'zod';

const PASSWORD_MIN_LENGTH = 6;
const PASSWORD_MAX_LENGTH = 128;

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Hãy nhập email.')
  .pipe(
    z
      .email('Email chưa đúng, ví dụ đúng: ten@example.com.')
      .max(254, 'Email dài tối đa 254 ký tự.'),
  );

const passwordSchema = z
  .string()
  .normalize('NFKC')
  .max(
    PASSWORD_MAX_LENGTH,
    `Mật khẩu dài tối đa ${PASSWORD_MAX_LENGTH} ký tự.`,
  );

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema.min(1, 'Hãy nhập mật khẩu.'),
});

export const registerSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, 'Hãy nhập tên hiển thị.')
    .max(50, 'Tên hiển thị dài tối đa 50 ký tự.')
    .regex(/^\P{Cc}*$/u, 'Tên hiển thị có ký tự không hợp lệ.'),
  email: emailSchema,
  password: passwordSchema.min(
    PASSWORD_MIN_LENGTH,
    `Mật khẩu cần ít nhất ${PASSWORD_MIN_LENGTH} ký tự.`,
  ),
});

export function browserTimezone(): string {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions() as {
    timeZone?: string;
  };
  return timeZone && isTimezoneName(timeZone) ? timeZone : 'UTC';
}

function isTimezoneName(value: string): boolean {
  if (!/^[a-z]/i.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
