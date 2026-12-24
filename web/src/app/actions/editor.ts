"use server";

import { revalidatePath } from "next/cache";
import { all, fromRow, loadPlacements, PLACEMENT_COLUMNS, toRow, type PlacementRow, type SavedPlacement } from "@/lib/rules-data";
import { supabaseServer } from "@/lib/supabase-server";

type Result = { error?: string };

async function admin() {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const { data: me } = user ? await sb.from("profiles").select("university_id").eq("id", user.id).single() : { data: null };
  return { sb, userId: user?.id, uni: (me as { university_id: string | null } | null)?.university_id };
}

export async function createDraftVersion(semesterId: string): Promise<Result> {
  const { sb, userId, uni } = await admin();
  if (!uni) return { error: "Sign in again to continue." };
  const { error } = await sb.from("timetable_versions").insert({ university_id: uni, semester_id: semesterId, status: "draft", created_by: userId });
  if (error) return { error: error.message };
  revalidatePath("/registry/editor");
  return {};
}

/** Published and reviewed versions are never edited directly: this makes a draft with the same classes. */
export async function copyToDraft(versionId: string): Promise<Result> {
  const { sb, userId, uni } = await admin();
  if (!uni) return { error: "Sign in again to continue." };
  const failed = { error: "Could not make a copy. Try again." };
  const { data: source } = await sb.from("timetable_versions").select("semester_id,status,quality_score").eq("id", versionId).eq("university_id", uni).maybeSingle();
  if (!source) return failed;
  const from = source as { semester_id: string; status: string; quality_score: number | null };
  let rows: SavedPlacement[];
  try {
    rows = await loadPlacements(sb, versionId);
  } catch {
    return failed;
  }
  const { data: made, error } = await sb
    .from("timetable_versions")
    .insert({ university_id: uni, semester_id: from.semester_id, status: "draft", quality_score: from.quality_score, notes: `Copied from the ${from.status} version`, created_by: userId })
    .select("id")
    .single();
  if (error) return failed;
  const draft = (made as { id: string }).id;
  if (rows.length > 0) {
    const { error: copyError } = await sb.from("placements").insert(rows.map((r) => ({ ...toRow(r), id: crypto.randomUUID(), university_id: uni, version_id: draft })));
    if (copyError) {
      await sb.from("timetable_versions").delete().eq("id", draft);
      return failed;
    }
  }
  revalidatePath("/registry/editor");
  return {};
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const isId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const isPeriod = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 24;
const isText = (v: unknown, max: number) => typeof v === "string" && v.length <= max;

/**
 * Saves one edit. Rows that change together are written in one statement, so a swap cannot half happen. Clashes are not checked again here; the editor asks for a
 * reason before it sends one, and publishing checks the whole timetable.
 */
export async function saveChanges(versionId: string, put: SavedPlacement[], remove: string[], action: string, reason?: string): Promise<Result> {
  const valid =
    isId(versionId) && isText(action, 300) && (reason === undefined || isText(reason, 500)) && Array.isArray(put) && Array.isArray(remove) && put.length + remove.length > 0 && put.length + remove.length <= 200 &&
    remove.every(isId) &&
    put.every((p) => isId(p.id) && isId(p.session) && isId(p.room) && isPeriod(p.day) && p.day <= 7 && isPeriod(p.start) && typeof p.locked === "boolean" && (p.override == null || isText(p.override, 500)));
  if (!valid) return { error: "That change could not be read, so it was not saved." };

  const { sb, userId, uni } = await admin();
  if (!uni) return { error: "Your session ended. Sign in again to keep editing." };
  const { data: version } = await sb.from("timetable_versions").select("semester_id,status").eq("id", versionId).eq("university_id", uni).maybeSingle();
  const v = version as { semester_id: string; status: string } | null;
  if (v?.status !== "draft") return { error: "This version is no longer a draft, so the change was not saved. Reload the page." };

  const ids = [...put.map((p) => p.id), ...remove];
  const sessions = [...new Set(put.map((p) => p.session))];
  const rooms = [...new Set(put.map((p) => p.room))];
  const [newest, old, knownSessions, knownRooms] = await Promise.all([
    sb.from("timetable_versions").select("id").eq("semester_id", v.semester_id).order("created_at", { ascending: false }).limit(1),
    sb.from("placements").select(`version_id,${PLACEMENT_COLUMNS}`).in("id", ids),
    sb.from("sessions").select("id").eq("semester_id", v.semester_id).in("id", sessions),
    sb.from("rooms").select("id").eq("university_id", uni).in("id", rooms),
  ]);
  if (newest.error || old.error || knownSessions.error || knownRooms.error) return { error: "The change was not saved. Try again." };
  if ((newest.data as { id: string }[])[0]?.id !== versionId) {
    return { error: "A newer version of this timetable has been made, so the change was not saved. Reload the page." };
  }
  const before = (old.data ?? []) as unknown as (PlacementRow & { version_id: string })[];
  if (before.some((p) => p.version_id !== versionId) || knownSessions.data.length !== sessions.length || knownRooms.data.length !== rooms.length) {
    return { error: "This class or room is no longer in the semester. Reload the page." };
  }

  // Logged first, so no change, and no override above all, can be saved without a record of it.
  const { error: logError } = await sb.from("change_log").insert({
    university_id: uni, version_id: versionId, actor: userId, action, before: before.map(fromRow), after: put, reason: reason ?? null,
  });
  if (logError) return { error: "The change was not saved. Try again." };

  if (put.length > 0) {
    const { error } = await sb.from("placements").upsert(put.map((p) => ({ ...toRow(p), university_id: uni, version_id: versionId })));
    if (error) return { error: "The change was not saved. Try again." };
  }
  if (remove.length > 0) {
    const { error } = await sb.from("placements").delete().eq("version_id", versionId).in("id", remove);
    if (error) return { error: "The change was not saved. Try again." };
  }

  if (remove.length > 0 || before.length < put.length) await updateShare(sb, versionId, v.semester_id);
  return {};
}

/** "% placed" is stored on the version, so it has to follow classes being added or taken off. */
async function updateShare(sb: Awaited<ReturnType<typeof supabaseServer>>, versionId: string, semesterId: string) {
  const [{ count }, sessions] = await Promise.all([
    sb.from("placements").select("id", { count: "exact", head: true }).eq("version_id", versionId),
    all<{ times_per_week: number }>((from, to) => sb.from("sessions").select("times_per_week").eq("semester_id", semesterId).order("id").range(from, to)),
  ]);
  const needed = sessions.reduce((n, s) => n + s.times_per_week, 0);
  if (needed > 0) await sb.from("timetable_versions").update({ quality_score: Math.min(100, Math.round((1000 * (count ?? 0)) / needed) / 10) }).eq("id", versionId);
}
