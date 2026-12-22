"use client";

import { useActionState } from "react";

type ActionResult = { error?: string };

/** A form for server actions that return `{ error }`, so failures are shown instead of dropped. */
export function ActionForm({
  action,
  className,
  children,
}: {
  action: (form: FormData) => Promise<ActionResult>;
  className?: string;
  children: React.ReactNode;
}) {
  const [state, formAction] = useActionState(
    async (_prev: ActionResult, form: FormData): Promise<ActionResult> => action(form),
    {}
  );
  return (
    <form action={formAction} className={className}>
      {children}
      {state.error ? (
        <p role="alert" className="col-span-full w-full text-[13px] text-bad-text">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
