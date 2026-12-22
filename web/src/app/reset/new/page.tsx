import { redirect } from "next/navigation";
import { currentProfile } from "@/lib/supabase-server";
import { Logo } from "@/components/brand";
import { ActionForm } from "@/components/action-form";
import { Field, inputCls, btnPrimaryCls } from "@/components/ui";
import { updatePassword } from "@/app/actions/auth";

export const instant = false;

export default async function NewPassword() {
  const profile = await currentProfile();
  if (!profile) redirect("/reset?expired=1");
  return (
    <div className="flex min-h-dvh items-center justify-center bg-page px-4">
      <div className="w-full max-w-sm rounded-xl border border-cardline bg-card p-8">
        <Logo />
        <h1 className="mt-4 text-xl font-bold text-heading">Choose a new password</h1>
        <p className="mt-1 text-[13px] text-body">For {profile.email}</p>
        <ActionForm action={updatePassword} className="mt-6 space-y-4">
          <Field label="New password" hint="At least 6 characters.">
            <input name="password" type="password" required minLength={6} autoComplete="new-password" className={inputCls} />
          </Field>
          <Field label="Repeat new password">
            <input name="confirm" type="password" required minLength={6} autoComplete="new-password" className={inputCls} />
          </Field>
          <button type="submit" className={`${btnPrimaryCls} w-full`}>Save password</button>
        </ActionForm>
      </div>
    </div>
  );
}
