import Link from "next/link";
import { Clock, Mail } from "lucide-react";
import { Logo } from "@/components/brand";
import { btnPrimaryCls, btnSecondaryCls } from "@/components/ui";
import { currentProfile } from "@/lib/supabase-server";
import { checkAccess } from "@/app/actions/auth";

export const instant = false;

export default async function Pending({ searchParams }: { searchParams: Promise<{ confirm?: string }> }) {
  const confirm = (await searchParams).confirm === "1";
  const profile = confirm ? null : await currentProfile();
  const Icon = confirm ? Mail : Clock;

  return (
    <div className="min-h-dvh bg-page">
      <header className="mx-auto flex h-16 max-w-3xl items-center px-6">
        <Logo />
      </header>
      <main className="mx-auto max-w-md px-6 pt-10 text-center">
        <div className="rounded-xl border border-cardline bg-card p-8 shadow-sm">
          <Icon size={22} className="mx-auto text-muted" strokeWidth={1.5} aria-hidden />
          <h1 className="mt-3 text-xl font-bold text-heading">{confirm ? "Confirm your email" : "Request pending"}</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-body">
            {confirm
              ? "We sent you a link. Open it in this browser and you’ll carry on where you left off. If it doesn’t arrive, check your spam folder."
              : "Your request to join is with the Registry. You’ll get access as soon as they approve it."}
          </p>
          <div className="mt-6 flex flex-col gap-2">
            {profile ? (
              <>
                <form action={checkAccess}>
                  <button type="submit" className={`${btnPrimaryCls} w-full`}>Check again</button>
                </form>
                <Link href="/signup" className={btnSecondaryCls}>Join another way</Link>
              </>
            ) : (
              <Link href="/login" className={btnPrimaryCls}>Go to sign in</Link>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
