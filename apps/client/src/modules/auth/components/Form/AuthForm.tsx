import { useState, type ReactNode } from 'react';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { showAuthError } from '@/modules/auth/utils/auth-errors';
import { SubmitButton } from '@/shared/components/Button/SubmitButton';

type AuthFormProps<T extends FieldValues, C, O> = {
  title: string;
  submitLabel: string;
  form: UseFormReturn<T, C, O>;
  onSubmit: (values: O) => Promise<void>;
  children: ReactNode;
  footer: ReactNode;
};

export function AuthForm<T extends FieldValues, C, O>({
  title,
  submitLabel,
  form,
  onSubmit,
  children,
  footer,
}: AuthFormProps<T, C, O>) {
  const { isSubmitting } = form.formState;
  // Not in the form's errors, which are cleared at the start of each submit.
  const [formError, setFormError] = useState({ message: '', attempt: 0 });

  const showFormError = (message: string) =>
    setFormError(({ attempt }) => ({ message, attempt: attempt + 1 }));

  const submit = form.handleSubmit(
    async (values) => {
      try {
        await onSubmit(values);
      } catch (error) {
        showFormError(showAuthError(form, error));
      }
    },
    () => showFormError(''),
  );

  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-center text-3xl font-bold text-slate-900">{title}</h1>
      <form
        noValidate
        className="mt-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!isSubmitting) void submit(event);
        }}
      >
        {/* Mounted while empty too, so that every message is announced. */}
        <div role="alert">
          {formError.message && (
            <p
              // Announces a repeated message again.
              key={formError.attempt}
              className="mb-6 rounded-lg bg-red-100 px-4 py-3 text-red-900"
            >
              {formError.message}
            </p>
          )}
        </div>
        <div className="space-y-4">{children}</div>
        <div className="mt-6">
          <SubmitButton isPending={isSubmitting}>{submitLabel}</SubmitButton>
        </div>
      </form>
      <p className="mt-6 text-center text-slate-700">{footer}</p>
    </main>
  );
}
