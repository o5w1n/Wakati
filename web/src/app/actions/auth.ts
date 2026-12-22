"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { errorMessage } from "@/lib/account";
import { supabaseServer } from "@/lib/supabase-server";

export async function signIn(form: FormData) {
  const sb = await supabaseServer();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message };
  redirect("/post-login");
}

export async function requestPasswordReset(form: FormData) {
  const sb = await supabaseServer();
  const email = String(form.get("email") ?? "").trim();
  if (!email) return { error: "Enter your email." };
  const { error } = await sb.auth.resetPasswordForEmail(email, {
    redirectTo: `${(await headers()).get("origin") ?? ""}/auth/callback?next=/reset/new`,
  });
  if (error) return { error: errorMessage(error, "Could not send reset link.") };
  return { sent: true as const };
}

export async function updatePassword(form: FormData): Promise<{ error?: string }> {
  const password = String(form.get("password") ?? "");
  if (password.length < 6) return { error: "Use at least 6 characters." };
  if (password !== String(form.get("confirm") ?? "")) return { error: "The two passwords don’t match." };
  const sb = await supabaseServer();
  const { error } = await sb.auth.updateUser({ password });
  if (error) return { error: error.message };
  redirect("/post-login");
}

/** Role and university live in the session token, so a new role needs a new token. */
export async function checkAccess() {
  const sb = await supabaseServer();
  await sb.auth.refreshSession();
  redirect("/post-login");
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/login");
}

export async function acceptInvite(form: FormData) {
  const sb = await supabaseServer();
  const token = String(form.get("token") ?? "").trim();
  if (!token) return { error: "Paste your invite token." };
  const { error } = await sb.rpc("accept_invite", { p_token: token });
  if (error) return { error: error.message };
  await sb.auth.refreshSession();
  redirect("/post-login");
}

export async function requestJoin(form: FormData) {
  const sb = await supabaseServer();
  const universityId = String(form.get("university_id") ?? "").trim();
  const role = String(form.get("role") ?? "").trim();
  const fullName = String(form.get("full_name") ?? "").trim() || null;
  if (!universityId || !role) return { error: "Choose an institution and a role." };
  const { error } = await sb.rpc("request_join", {
    p_university_id: universityId,
    p_role: role,
    p_full_name: fullName,
  });
  if (error) return { error: error.message };
  redirect("/signup/pending");
}
