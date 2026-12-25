import type { SupabaseClient } from "@supabase/supabase-js";
import { buildRuleBook, type RuleBook, type RulePlacement } from "@/lib/rules";

type Page = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** Supabase returns at most 1000 rows at a time; a missed page here would mean missed clashes. */
export async function all<T>(page: (from: number, to: number) => Page): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

/** Reads everything the hard rules need for one semester. solver/worker.py load() reads the same tables. */
export async function loadRuleBook(sb: SupabaseClient, universityId: string, semesterId: string): Promise<RuleBook> {
  const uni = (table: string, columns: string, ...order: string[]) => (from: number, to: number) =>
    order.reduce((q, c) => q.order(c), sb.from(table).select(columns).eq("university_id", universityId)).range(from, to);
  const sem = (table: string, columns: string, ...order: string[]) => (from: number, to: number) =>
    order.reduce((q, c) => q.order(c), sb.from(table).select(columns).eq("semester_id", semesterId)).range(from, to);
  const slot = "day_of_week,period_index";
  type Slot = { day_of_week: number; period_index: number };

  const [rooms, sessions, sessionCourses, courses, cohortCourses, students, choices, availability, blocked, periods, lecturers, rules] = await Promise.all([
    all<{ id: string; code: string; capacity: number; type: string; active: boolean }>(uni("rooms", "id,code,capacity,type,active", "id")),
    all<{
      id: string; session_key: string; length_periods: number; times_per_week: number; required_room_type: string;
      expected_students: number; lecturer_id: string | null; group_label: string | null;
    }>(sem("sessions", "id,session_key,length_periods,times_per_week,required_room_type,expected_students,lecturer_id,group_label", "id")),
    all<{ session_id: string; course_id: string }>(uni("session_courses", "session_id,course_id", "session_id", "course_id")),
    all<{ id: string; is_elective: boolean }>(uni("courses", "id,is_elective", "id")),
    all<{ cohort_id: string; course_id: string }>(uni("cohort_courses", "cohort_id,course_id", "cohort_id", "course_id")),
    all<{ id: string; cohort_id: string | null }>(uni("students", "id,cohort_id", "id")),
    all<{ student_id: string; course_id: string }>(sem("elective_choices", "student_id,course_id", "student_id", "course_id")),
    all<Slot & { lecturer_id: string; status: string }>(sem("lecturer_availability", `lecturer_id,${slot},status`, "lecturer_id", "day_of_week", "period_index")),
    all<Slot & { room_id: string | null }>(sem("blocked_slots", `${slot},room_id`, "id")),
    all<Slot>(sem("periods", slot, "id")),
    all<{ id: string; name: string }>(uni("lecturers", "id,name", "id")),
    all<{ rule_id: string; enabled: boolean; weight: number; params: Record<string, number> | null }>(sem("semester_rules", "rule_id,enabled,weight,params", "rule_id")),
  ]);

  const group = <T,>(rows: T[], key: (r: T) => string, value: (r: T) => string) => {
    const out: Record<string, string[]> = {};
    for (const r of rows) (out[key(r)] ??= []).push(value(r));
    return out;
  };
  const coursesOf = group(sessionCourses, (r) => r.session_id, (r) => r.course_id);
  const choicesOf = group(choices, (r) => r.student_id, (r) => r.course_id);
  const cohortOf = new Map(students.map((s) => [s.id, s.cohort_id]));
  const lecturerName = new Map(lecturers.map((l) => [l.id, l.name]));
  return buildRuleBook({
    grid: periods.map((p) => [p.day_of_week, p.period_index]),
    rooms: rooms.map((r) => ({ id: r.id, name: r.code, capacity: r.capacity, type: r.type, active: r.active })),
    sessions: sessions.map((s) => ({
      id: s.id, name: s.session_key, courses: coursesOf[s.id] ?? [], length: s.length_periods, times: s.times_per_week,
      roomType: s.required_room_type, expected: s.expected_students, lecturer: s.lecturer_id,
      lecturerName: s.lecturer_id ? lecturerName.get(s.lecturer_id) : null, group: s.group_label,
    })),
    electives: courses.filter((c) => c.is_elective).map((c) => c.id),
    cohorts: group(cohortCourses, (r) => r.course_id, (r) => r.cohort_id),
    students: Object.entries(choicesOf).map(([id, cs]) => ({ cohort: cohortOf.get(id) ?? null, courses: cs })),
    unavailable: availability.filter((a) => a.status === "unavailable").map((a) => [a.lecturer_id, a.day_of_week, a.period_index]),
    blocked: blocked.map((b) => [b.day_of_week, b.period_index, b.room_id]),
    preferred: availability.filter((a) => a.status === "preferred").map((a) => [a.lecturer_id, a.day_of_week, a.period_index]),
    prefs: Object.fromEntries(
      rules
        .filter((r) => r.rule_id.startsWith("P") && r.enabled)
        .map((r) => [r.rule_id, { weight: r.weight, limit: r.params?.max_periods_per_day ?? r.params?.max_consecutive }])
    ),
  });
}

/** A placement as the editor holds and saves it. */
export interface SavedPlacement extends RulePlacement {
  id: string;
  locked: boolean;
}

export async function loadPlacements(sb: SupabaseClient, versionId: string): Promise<SavedPlacement[]> {
  const rows = await all<PlacementRow>((from, to) =>
    sb.from("placements").select(PLACEMENT_COLUMNS).eq("version_id", versionId).order("id").range(from, to)
  );
  return rows.map(fromRow);
}

export const PLACEMENT_COLUMNS = "id,session_id,day_of_week,start_period,room_id,locked,override_reason";
export interface PlacementRow {
  id: string;
  session_id: string;
  day_of_week: number;
  start_period: number;
  room_id: string;
  locked: boolean;
  override_reason: string | null;
}
export const fromRow = (p: PlacementRow): SavedPlacement => ({
  id: p.id, session: p.session_id, day: p.day_of_week, start: p.start_period, room: p.room_id, locked: p.locked, override: p.override_reason,
});
export const toRow = (p: SavedPlacement): PlacementRow => ({
  id: p.id, session_id: p.session, day_of_week: p.day, start_period: p.start, room_id: p.room, locked: p.locked, override_reason: p.override || null,
});
