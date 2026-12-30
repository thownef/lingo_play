import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link, useLocation } from 'react-router';
import { PagePath } from '@/shared/core/enum';
import { AuthForm } from '@/modules/auth/components/Form/AuthForm';
import { FormInput } from '@/shared/components/Input/FormInput';
import { useAuth } from '@/shared/providers/AuthProvider';
import { loginSchema } from '@/modules/auth/core/config/form/auth-form';

export function LoginPage() {
  const { login } = useAuth();
  const location = useLocation();
  const form = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const { errors } = form.formState;

  return (
    <AuthForm
      title="Đăng nhập"
      submitLabel="Đăng nhập"
      form={form}
      onSubmit={login}
      footer={
        <>
          Chưa có tài khoản?
          <Link
            to={PagePath.REGISTER}
            state={location.state as unknown}
            className="underline"
          >
            Đăng ký
          </Link>
        </>
      }
    >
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
        autoComplete="current-password"
        error={errors.password?.message}
      />
    </AuthForm>
  );
}
