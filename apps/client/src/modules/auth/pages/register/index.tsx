import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useLocation } from 'react-router';
import { PagePath } from '@/shared/core/enum';
import { AuthForm } from '@/modules/auth/components/Form/AuthForm';
import { FormInput } from '@/shared/components/Input/FormInput';
import { useAuth } from '@/shared/providers/AuthProvider';
import {
  browserTimezone,
  registerSchema,
} from '@/modules/auth/core/config/form/auth-form';

export function RegisterPage() {
  const { register } = useAuth();
  const location = useLocation();
  const form = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { displayName: '', email: '', password: '' },
  });
  const { errors } = form.formState;

  return (
    <AuthForm
      title="Đăng ký"
      submitLabel="Đăng ký"
      form={form}
      onSubmit={(values) =>
        register({ ...values, timezone: browserTimezone() })
      }
      footer={
        <>
          Đã có tài khoản? {/* The state holds the page to return to. */}
          <Link
            to={PagePath.LOGIN}
            state={location.state as unknown}
            className="underline"
          >
            Đăng nhập
          </Link>
        </>
      }
    >
      <FormInput
        {...form.register('displayName')}
        label="Tên hiển thị"
        type="text"
        autoComplete="name"
        error={errors.displayName?.message}
      />
      <FormInput
        {...form.register('email')}
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
      />
      <FormInput
        {...form.register('password')}
        label="Mật khẩu"
        type="password"
        autoComplete="new-password"
        error={errors.password?.message}
      />
    </AuthForm>
  );
}
