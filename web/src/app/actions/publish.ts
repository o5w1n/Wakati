"use server";

import { revalidatePath } from "next/cache";
import { checkRules, type RuleBook } from "@/lib/rules";
import { loadPlacements, loadRuleBook } from "@/lib/rules-data";
import { supabaseServer } from "@/lib/supabase-server";

export async function setVersionStatus(versionId: string, status: "draft" | "review"): Promise<{ error?: string }> {
  // Publishing has to go through publishVersion, which checks for clashes first.
  if (status !== "draft" && status !== "review") return { error: "Use Publish to publish a version." };
  const sb = await supabaseServer();
  // A published version stays as it is; the editor changes a copy of it.
  const { data, error } = await sb.from("timetable_versions").update({ status }).eq("id", versionId).neq("status", "published").select("id");
  if (error) return { error: error.message };
  if (data.length === 0) return { error: "This version is published, so its status can’t be changed." };
  revalidatePath("/registry/publish");
  revalidatePath("/registry/editor");
  return {};
}

export async function publishVersion(versionId: string, semesterId: string, form: FormData): Promise<{ error?: string }> {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return { error: "Not signed in." };

  const { data: me } = await sb.from("profiles").select("university_id").eq("id", user.id).single();
  const uni = (me as { university_id: string } | null)?.university_id;
  if (!uni) return { error: "Your account isn’t part of an institution." };
  let result: ReturnType<typeof checkRules>;
  let book: RuleBook;
  try {
    const [rules, placements] = await Promise.all([loadRuleBook(sb, uni, semesterId), loadPlacements(sb, versionId)]);
    if (placements.length === 0) return { error: "This version has no classes in it yet." };
    if (placements.some((p) => !rules.sessions[p.session])) return { error: "This version belongs to a different semester." };
    book = rules;
    result = checkRules(rules, placements);
  } catch {
    return { error: "Could not check this timetable for clashes, so it was not published. Try again." };
  }
  const { violations, unplaced } = result;
  if (violations.length > 0) {
    const more = violations.length > 3 ? ` And ${violations.length - 3} more.` : "";
    return {
      error: `Not published: ${violations.length} clash${violations.length === 1 ? "" : "es"} to fix or override in the editor. ${violations.slice(0, 3).map((v) => v.message).join(" ")}${more}`,
    };
  }
  const missing = unplaced.reduce((n, u) => n + u.missing, 0);
  if (missing > 0 && form.get("accept_unplaced") !== "on") {
    const names = unplaced.slice(0, 5).map((u) => book.sessions[u.session].name).join(", ");
    return {
      error: `Not published: ${missing} class${missing === 1 ? " is" : "es are"} not on the timetable (${names}${unplaced.length > 5 ? ", …" : ""}). Place them in the editor, or tick the box to publish without them.`,
    };
  }

  // one published version per semester (partial unique index): archive the old one first
  const { error: archErr } = await sb
    .from("timetable_versions")
    .update({ status: "review", notes: "Archived: superseded by a newer publish." })
    .eq("semester_id", semesterId)
    .eq("status", "published");
  if (archErr) return { error: archErr.message };
  const { error } = await sb.from("timetable_versions").update({ status: "published" }).eq("id", versionId);
  if (error) return { error: error.message };
  await sb.from("semesters").update({ status: "published" }).eq("id", semesterId);

  // notify: one row per profile in the university (recipient reads own)
  const { data: members } = await sb.from("profiles").select("id").eq("university_id", uni);
  const notifs = ((members ?? []) as { id: string }[]).map((m) => ({
    university_id: uni,
    recipient: m.id,
    type: "publish",
    title: "New timetable published",
    body: "Your personal timetable is ready. Check your portal.",
    link: "/student/timetable",
  }));
  if (notifs.length > 0) await sb.from("notifications").insert(notifs);
  if (missing > 0) {
    await sb.from("change_log").insert({
      university_id: uni, version_id: versionId, actor: user.id,
      action: `Published with ${missing} class${missing === 1 ? "" : "es"} not on the timetable`,
    });
  }
  revalidatePath("/registry/publish");
  return {};
}
