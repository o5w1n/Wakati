"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { Logo } from "@/components/brand";
import { Field, inputCls, btnPrimaryCls } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase-client";
import { clearSetup, createAccount, errorMessage, loadSetup, saveSetup } from "@/lib/account";

export function JoinClient({ signedInEmail, initialName }: { signedInEmail: string | null; initialName: string }) {
  const router = useRouter();
  const [institutionCode, setInstitutionCode] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [fullName, setFullName] = useState(initialName);
  // Set once the account exists, so a wrong code can be retried without signing up twice.
  const [account, setAccount] = useState(signedInEmail);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const saved = loadSetup("join", signedInEmail);
    if (saved.institutionCode) setInstitutionCode(saved.institutionCode);
    if (saved.accessCode) setAccessCode(saved.accessCode);
    if (saved.fullName) setFullName(saved.fullName);
  }, [signedInEmail]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setPending(true);
    try {
      const sb = supabaseBrowser();
      if (!account) {
        const outcome = await createAccount(sb, { email, password, fullName, next: "/join" });
        if (outcome === "confirm") {
          saveSetup("join", email, { institutionCode, accessCode, fullName });
          router.push("/signup/pending?confirm=1");
          return;
        }
        setAccount(email.trim());
      }

      const { error: rpcErr } = await sb.rpc("redeem_access_code", {
        p_institution_code: institutionCode.trim(),
        p_access_code: accessCode.trim(),
        p_full_name: fullName.trim() || null,
      });
      if (rpcErr) throw rpcErr;

      clearSetup("join");
      await sb.auth.refreshSession();
      router.push("/post-login");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not join institution."));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-h-dvh bg-page">
      <header className="mx-auto flex h-16 max-w-3xl items-center px-6">
        <Logo />
      </header>
      <main className="mx-auto max-w-md px-6 pb-16">
        <h1 className="text-center text-[28px] font-bold tracking-tight text-heading">Join your institution</h1>
        <p className="mt-1.5 text-center text-sm text-body">
          {account
            ? <>Signed in as <span className="font-medium text-heading">{account}</span>. Enter the codes your Registry gave you.</>
            : "Create your account with your institution code and the access code given to you (student, lecturer, or HOD). After this you can sign in regularly with your email and password."}
        </p>
        <form onSubmit={onSubmit} className="mt-6 space-y-4 rounded-xl border border-cardline bg-card p-6 shadow-sm">
          <Field label="Institution code" hint="Provided by your institution (e.g. ACITY).">
            <input value={institutionCode} onChange={(e) => setInstitutionCode(e.target.value.toUpperCase())} required placeholder="ACITY" className={inputCls} />
          </Field>
          <Field label="Access code" hint="Your student, lecturer, or HOD access code from the Registry.">
            <input value={accessCode} onChange={(e) => setAccessCode(e.target.value.toUpperCase())} required placeholder="e.g. STUD-AB12CD" className={`${inputCls} font-mono`} />
          </Field>
          <div className="border-t border-cardline pt-2" />
          <Field label="Full name">
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} required placeholder="Ama Serwaa" className={inputCls} />
          </Field>
          {!account && (<>
          <Field label="Email">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@acity.edu.gh" className={inputCls} />
          </Field>
          <Field label="Password" hint="At least 6 characters. Use this to sign in regularly.">
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder="••••••••"
                className={`${inputCls} pr-10`}
              />
              <button type="button" onClick={() => setShowPw((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-heading" aria-label={showPw ? "Hide password" : "Show password"}>
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>
          </>)}
          {error ? <p className="text-[13px] text-bad-text">{error}</p> : null}
          <button type="submit" disabled={pending} className={`${btnPrimaryCls} w-full`}>
            {pending ? (account ? "Joining…" : "Creating account…") : account ? "Join institution" : "Create account & join"}
          </button>
          {!account && <p className="text-center text-[13px] text-body">
            Already have an account? <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link>
          </p>}
          <p className="text-center">
            <Link href={account ? "/signup" : "/get-started"} className="text-[13px] text-body hover:text-heading">← Back</Link>
          </p>
        </form>
      </main>
    </div>
  );
}
