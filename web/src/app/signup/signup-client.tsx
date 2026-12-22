"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, KeyRound, Lock, Mail, User } from "lucide-react";
import { Logo } from "@/components/brand";
import { btnPrimaryCls, btnSecondaryCls, inputCls, inputWithIconCls } from "@/components/ui";
import { acceptInvite, signOut } from "@/app/actions/auth";
import { createAccount, errorMessage } from "@/lib/account";
import { supabaseBrowser } from "@/lib/supabase-client";

const initial = { error: "" } as { error?: string };

function InviteForm({ initialInvite }: { initialInvite: string }) {
  const [state, action, pending] = useActionState(
    async (_: typeof initial, form: FormData) => (await acceptInvite(form)) ?? initial,
    initial
  );

  return (
    <form action={action} className="mt-5 space-y-4">
      <div>
        <label htmlFor="token" className="mb-1.5 block text-[13px] font-medium text-heading">
          Invite token
        </label>
        <div className="relative">
          <KeyRound size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            id="token"
            name="token"
            required
            defaultValue={initialInvite}
            placeholder="Paste the token from your admin…"
            className={`${inputWithIconCls} font-mono`}
          />
        </div>
      </div>
      {state?.error ? <p className="text-[13px] text-bad-text">{state.error}</p> : null}
      <button type="submit" disabled={pending} className={`${btnPrimaryCls} w-full !h-11`}>
        {pending ? "Accepting…" : <>Accept invite <ArrowRight size={15} aria-hidden /></>}
      </button>
    </form>
  );
}

export default function SignupClient({
  signedInEmail,
  initialInvite,
  requestStatus,
}: {
  signedInEmail: string | null;
  initialInvite: string;
  requestStatus: "pending" | "approved" | "rejected" | null;
}) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteToken, setInviteToken] = useState(initialInvite);
  const [showPw, setShowPw] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function onCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setPending(true);
    try {
      const sb = supabaseBrowser();
      const token = inviteToken.trim();
      const outcome = await createAccount(sb, {
        email,
        password,
        fullName,
        next: token ? `/signup?invite=${encodeURIComponent(token)}` : "/signup",
      });
      if (outcome === "confirm") {
        router.push("/signup/pending?confirm=1");
        return;
      }

      if (token) {
        const { error: rpcErr } = await sb.rpc("accept_invite", { p_token: token });
        if (rpcErr) {
          // The account exists now, so carry on from the signed-in view instead of signing up again.
          router.refresh();
          throw rpcErr;
        }
        await sb.auth.refreshSession();
        router.push("/post-login");
        router.refresh();
        return;
      }

      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not create account."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid min-h-dvh bg-page md:grid-cols-2">
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <Logo />

          {signedInEmail ? (
            <>
              <h1 className="mt-8 text-[28px] font-bold tracking-tight text-heading">Complete your setup</h1>
              <p className="mt-1.5 text-sm text-body">
                Signed in as <span className="font-medium text-heading">{signedInEmail}</span>. Accept an invite token or choose how to join an institution.
              </p>

              {requestStatus === "rejected" && (
                <p className="mt-4 rounded-lg bg-warn-bg px-3 py-2 text-[13px] text-warn-text">
                  Your last request to join was declined. Check with your Registry, or join another way below.
                </p>
              )}
              {error ? <p className="mt-4 text-[13px] text-bad-text">{error}</p> : null}

              <InviteForm initialInvite={initialInvite} />

              <div className="mt-6 space-y-2.5 border-t border-cardline pt-5">
                <Link href="/signup/request" className={`${btnSecondaryCls} w-full`}>
                  Request to join an institution
                </Link>
                <Link href="/create-institution" className={`${btnSecondaryCls} w-full`}>
                  Create a new institution
                </Link>
              </div>
              <p className="mt-5 text-center text-[13px] text-body">
                Have an access code?{" "}
                <Link href="/join" className="font-medium text-primary hover:underline">
                  Join with access code
                </Link>
              </p>
              <form action={signOut} className="mt-3 text-center">
                <button type="submit" className="text-[13px] text-body hover:text-heading">Not you? Sign out</button>
              </form>
            </>
          ) : (
            <>
              <h1 className="mt-8 text-[28px] font-bold tracking-tight text-heading">Create your account</h1>
              <p className="mt-1.5 text-sm text-body">Sign up for Wakati to join or set up your university.</p>

              <form onSubmit={onCreateAccount} className="mt-7 space-y-4">
                <div>
                  <label htmlFor="full_name" className="mb-1.5 block text-[13px] font-medium text-heading">
                    Full name
                  </label>
                  <div className="relative">
                    <User size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      id="full_name"
                      name="full_name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ama Serwaa"
                      className={inputWithIconCls}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="email" className="mb-1.5 block text-[13px] font-medium text-heading">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      id="email"
                      name="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@acity.edu.gh"
                      className={inputWithIconCls}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="password" className="mb-1.5 block text-[13px] font-medium text-heading">
                    Password
                  </label>
                  <div className="relative">
                    <Lock size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                    <input
                      id="password"
                      name="password"
                      type={showPw ? "text" : "password"}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className={`${inputWithIconCls} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((s) => !s)}
                      aria-label={showPw ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted transition-colors hover:text-heading"
                    >
                      {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label htmlFor="invite_token" className="mb-1.5 block text-[13px] font-medium text-heading">
                    Invite token <span className="font-normal text-muted">(optional)</span>
                  </label>
                  <input
                    id="invite_token"
                    name="invite_token"
                    type="text"
                    value={inviteToken}
                    onChange={(e) => setInviteToken(e.target.value)}
                    placeholder="Paste token if an admin invited you"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                {error ? <p className="text-[13px] text-bad-text">{error}</p> : null}

                <button type="submit" disabled={pending} className={`${btnPrimaryCls} w-full !h-11`}>
                  {pending ? "Creating account…" : "Create account"}
                </button>

                <div className="flex items-center justify-between text-[13px]">
                  <Link href="/login" className="font-medium text-primary hover:underline">
                    Already have an account? Sign in
                  </Link>
                  <Link href="/get-started" className="text-body hover:text-heading">
                    All options
                  </Link>
                </div>
              </form>

              <div className="mt-6 rounded-xl border border-cardline bg-card p-4 text-[13px] text-body">
                <div className="font-semibold text-heading">Have an institution access code?</div>
                <p className="mt-1">
                  Students, lecturers, and HODs with a Registry access code can sign up and join in one step.
                </p>
                <Link href="/join" className="mt-2 inline-block font-medium text-primary hover:underline">
                  Join with access code →
                </Link>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="relative hidden overflow-hidden bg-gradient-to-br from-sidebar via-[#1a2440] to-primary/80 md:block" aria-hidden>
        <div
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 20%, #fff 0, transparent 25%), radial-gradient(circle at 80% 30%, #fff 0, transparent 20%), radial-gradient(circle at 40% 80%, #fff 0, transparent 30%)",
          }}
        />
        <div className="absolute inset-x-10 bottom-12 rounded-2xl border border-white/15 bg-white/10 p-6 text-white backdrop-blur-sm">
          <div className="text-lg font-bold">Get started with Wakati</div>
          <p className="mt-1 text-sm text-white/80">
            One account connects you to your university’s live timetable, room availability, and schedule updates.
          </p>
          <ul className="mt-3 space-y-1.5 text-sm text-white/85">
            <li>• Registry: register your institution &amp; generate timetables</li>
            <li>• HODs &amp; Lecturers: submit availability &amp; view teaching schedules</li>
            <li>• Students: view your cohort, courses &amp; free rooms</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
