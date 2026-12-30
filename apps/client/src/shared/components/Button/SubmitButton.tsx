import type { ReactNode } from 'react';

type SubmitButtonProps = { isPending: boolean; children: ReactNode };

/** The form must ignore a submit while `isPending`: Enter also submits. */
export function SubmitButton({ isPending, children }: SubmitButtonProps) {
  return (
    <button
      type="submit"
      // Not `disabled`, which would drop the keyboard focus.
      aria-disabled={isPending}
      aria-busy={isPending}
      className="w-full rounded-lg bg-slate-900 px-4 py-2 text-white outline-offset-2 outline-slate-900 focus-visible:outline-2"
    >
      <span className="relative">
        {isPending && (
          <span
            aria-hidden="true"
            className="absolute inset-y-0 right-full mr-2 flex animate-appear-late items-center"
          >
            <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          </span>
        )}
        {children}
      </span>
    </button>
  );
}
