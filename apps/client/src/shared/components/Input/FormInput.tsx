import { useId, type ComponentProps } from 'react';

type FormInputProps = ComponentProps<'input'> & {
  label: string;
  hint?: string;
  error?: string;
};

export function FormInput({ label, hint, error, ...input }: FormInputProps) {
  const id = useId();
  const note = error ?? hint;

  return (
    <div>
      <label htmlFor={id} className="block font-medium text-slate-900">
        {label}
      </label>
      <input
        {...input}
        id={id}
        required
        aria-invalid={error !== undefined}
        aria-describedby={note ? `${id}-note` : undefined}
        className="mt-1 block w-full rounded-lg border border-slate-500 px-3 py-2 text-slate-900 outline-offset-2 outline-slate-900 focus-visible:outline-2 aria-invalid:border-red-700"
      />
      {note && (
        <p
          id={`${id}-note`}
          className={`mt-1 text-sm ${error ? 'text-red-700' : 'text-slate-700'}`}
        >
          {note}
        </p>
      )}
    </div>
  );
}
