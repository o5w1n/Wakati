"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";

async function setLink(profileId: string, recordId: string | null): Promise<{ error?: string }> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("link_member", { p_profile_id: profileId, p_record_id: recordId });
  if (error) return { error: error.message };
  revalidatePath("/registry/members");
  return {};
}

export async function inviteMember(form: FormData) {
  const sb = await supabaseServer();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = String(form.get("role") ?? "").trim();
  if (!email || !role) return { error: "Email and role are required." };
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { error: "Not signed in." };
  const { data: me } = await sb.from("profiles").select("university_id").eq("id", user.id).single();
  const universityId = (me as { university_id: string | null } | null)?.university_id;
  if (!universityId) return { error: "Your account isn’t part of an institution." };
  const { error } = await sb.from("invites").insert({
    university_id: universityId,
    email,
    role,
    invited_by: user.id,
  });
  if (error?.code === "23505") return { error: "That email has already been invited." };
  if (error) return { error: error.message };
  revalidatePath("/registry/members");
  return {};
}

export async function reviewRequest(requestId: string, approve: boolean) {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("review_join_request", {
    p_request_id: requestId,
    p_approve: approve,
  });
  if (error) return { error: error.message };
  revalidatePath("/registry/members");
  return {};
}

export async function revokeInvite(inviteId: string) {
  const sb = await supabaseServer();
  const { error } = await sb.from("invites").delete().eq("id", inviteId);
  if (error) return { error: error.message };
  revalidatePath("/registry/members");
  return {};
}

/** Lecturers are picked from a list (record_id); students are looked up by index number. */
export async function linkMember(profileId: string, form: FormData): Promise<{ error?: string }> {
  const sb = await supabaseServer();
  let recordId = String(form.get("record_id") ?? "").trim();
  const indexNumber = String(form.get("index_number") ?? "").trim();
  if (indexNumber) {
    const { data: member } = await sb.from("profiles").select("university_id").eq("id", profileId).maybeSingle();
    const universityId = (member as { university_id: string } | null)?.university_id;
    if (!universityId) return { error: "Member not found." };
    const { data, error } = await sb
      .from("students")
      .select("id")
      .eq("university_id", universityId)
      .eq("index_number", indexNumber)
      .maybeSingle();
    if (error) return { error: error.message };
    if (!data) return { error: "No student has that index number." };
    recordId = (data as { id: string }).id;
  }
  if (!recordId) return { error: "Choose a record first." };
  return setLink(profileId, recordId);
}

export async function unlinkMember(profileId: string): Promise<{ error?: string }> {
  return setLink(profileId, null);
}
