import { createHash } from "node:crypto";
import { connection } from "next/server";
import Link from "next/link";
import { Shell } from "@/components/shell";
import { PageHeader, EmptyState, btnPrimaryCls } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { supabaseServer } from "@/lib/supabase-server";
import { all, loadPlacements, loadRuleBook } from "@/lib/rules-data";
import { createDraftVersion } from "@/app/actions/editor";
import { EditorClient, type ClassInfo } from "./editor-client";

export const instant = false;

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);

export default async function EditorPage() {
  await connection();
  const sb = await supabaseServer();
  const { data: semesters } = await sb.from("semesters").select("id,name,university_id").order("created_at", { ascending: false }).limit(1);
  const active = ((semesters ?? []) as { id: string; name: string; university_id: string }[])[0];
  if (!active) {
    return (
      <Shell role="registry" active="/registry/editor">
        <PageHeader title="Editor" sub="No semester yet." />
        <EmptyState title="No semester" sub="Create a semester in Settings first." />
      </Shell>
    );
  }

  // Always the newest version, the same one Review and publish shows.
  const { data: versions } = await sb.from("timetable_versions").select("id,status").eq("semester_id", active.id).order("created_at", { ascending: false }).limit(1);
  const version = ((versions ?? []) as { id: string; status: string }[])[0];
  if (!version) {
    return (
      <Shell role="registry" active="/registry/editor">
        <PageHeader title="Editor" sub={`${active.name} · no version yet`} />
        <EmptyState
          title="No draft yet"
          sub="Generate a timetable to start from, or place every class by hand."
          action={
            <div className="flex items-center gap-3">
              <Link href="/registry/generate" className={btnPrimaryCls}>Generate a draft</Link>
              <ActionForm action={createDraftVersion.bind(null, active.id)}>
                <button className="text-[13px] font-medium text-primary hover:underline">Start an empty draft</button>
              </ActionForm>
            </div>
          }
        />
      </Shell>
    );
  }

  const uni = active.university_id;
  const [book, placements, courses, cohorts, components, periods] = await Promise.all([
    loadRuleBook(sb, uni, active.id),
    loadPlacements(sb, version.id),
    all<{ id: string; code: string; title: string; department: string }>((a, b) => sb.from("courses").select("id,code,title,department").eq("university_id", uni).order("code").range(a, b)),
    all<{ id: string; level: number; programmes: One<{ code: string }> }>((a, b) => sb.from("cohorts").select("id,level,programmes(code)").eq("university_id", uni).order("id").range(a, b)),
    all<{ id: string; component: string }>((a, b) => sb.from("sessions").select("id,component").eq("semester_id", active.id).order("id").range(a, b)),
    all<{ period_index: number; start_time: string; end_time: string }>((a, b) =>
      sb.from("periods").select("period_index,start_time,end_time").eq("semester_id", active.id).order("day_of_week").order("period_index").range(a, b)
    ),
  ]);

  const course = new Map(courses.map((c) => [c.id, c]));
  const component = new Map(components.map((s) => [s.id, s.component]));
  const classes: Record<string, ClassInfo> = {};
  for (const s of Object.values(book.sessions)) {
    const taken = s.courses.flatMap((c) => course.get(c) ?? []);
    classes[s.id] = {
      name: s.name,
      codes: taken.length > 0 ? taken.map((c) => c.code) : [s.name],
      title: taken.map((c) => c.title).join(" / "),
      component: component.get(s.id) ?? "theory",
      departments: [...new Set(taken.map((c) => c.department))],
    };
  }
  const cohortNames = Object.fromEntries(cohorts.map((c) => [c.id, `${first(c.programmes)?.code ?? "Programme"} L${c.level}`]));
  // The browser keeps the editor's state between visits, so it starts over when classes or rooms came or went.
  const contents = createHash("sha256").update([...Object.keys(book.sessions), ...Object.keys(book.rooms)].sort().join()).digest("base64url");
  // Times are shown once for the week, from the first day that has each period.
  const times: Record<number, [string, string]> = {};
  for (const p of periods) times[p.period_index] ??= [p.start_time.slice(0, 5), p.end_time.slice(0, 5)];

  return (
    <Shell role="registry" active="/registry/editor">
      <EditorClient
        key={`${version.id} ${version.status} ${contents}`}
        semester={active.name}
        versionId={version.id}
        status={version.status}
        initial={placements}
        book={book}
        classes={classes}
        cohortNames={cohortNames}
        times={times}
      />
    </Shell>
  );
}
