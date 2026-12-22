import type { SupabaseClient } from "@supabase/supabase-js";

/** Supabase errors are not always Error instances, so read the message defensively. */
export function errorMessage(e: unknown, fallback: string): string {
  if (typeof e === "object" && e !== null) {
    const code = "code" in e && typeof e.code === "string" ? e.code : "";
    const message = "message" in e && typeof e.message === "string" ? e.message : "";
    if (code === "over_email_send_rate_limit" || /email rate limit exceeded/i.test(message)) {
      return "Too many emails were sent recently. Try again in about an hour.";
    }
    if (code === "email_address_not_authorized") {
      return "We can’t send email to that address yet. Ask your Registry for help.";
    }
    if (message) return message;
  }
  return fallback;
}

/**
 * Creates the login account from the browser. `next` is where the confirmation email returns to.
 * Resolves to "confirm" when the person has to confirm their email before continuing.
 */
export async function createAccount(
  sb: SupabaseClient,
  { email, password, fullName, next }: { email: string; password: string; fullName: string; next: string }
): Promise<"signed-in" | "confirm"> {
  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { full_name: fullName.trim() },
      emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) throw error;
  if (data.session) return "signed-in";
  // With email confirmation on, Supabase hides that an address is taken by returning no identities.
  if (data.user?.identities?.length === 0) {
    throw new Error("An account with this email already exists. Sign in to continue.");
  }
  return "confirm";
}

// Form details kept while the person goes to confirm their email. Never holds a password.
const KEY = "wakati_setup_";

// Tied to the email that signed up, so the next person on a shared computer never sees them.
export function saveSetup(kind: "join" | "create", email: string, data: Record<string, string>) {
  try {
    localStorage.setItem(KEY + kind, JSON.stringify({ ...data, email: email.trim().toLowerCase() }));
  } catch {
    /* storage blocked: they retype the details */
  }
}

export function loadSetup(kind: "join" | "create", signedInEmail: string | null): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY + kind) ?? "{}");
    if (typeof v !== "object" || v === null) return {};
    if (!signedInEmail || !("email" in v) || v.email !== signedInEmail.toLowerCase()) return {};
    return Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return {};
  }
}

export function clearSetup(kind: "join" | "create") {
  try {
    localStorage.removeItem(KEY + kind);
  } catch {
    /* nothing stored */
  }
}
