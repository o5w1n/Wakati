import { connection } from "next/server";
import Link from "next/link";
import { Check } from "lucide-react";
import { Shell } from "@/components/shell";
import { PageHeader, MetricCard, EmptyState, btnPrimaryCls } from "@/components/ui";
import { supabaseServer } from "@/lib/supabase-server";
import { cn } from "@/lib/cn";

export const instant = false;

export default async function RegistryDashboard() {
  await connection();
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) {
    return (
      <Shell role="registry" active="/registry">
        <PageHeader title="Dashboard" sub="Sign in to view." />
      </Shell>
    );
  }
  const { data: profile } = await sb.from("profiles").select("university_id").eq("id", user.id).single();
  const uni = (profile as { university_id: string } | null)?.university_id;
  const { data: uniRow } = await sb.from("universities").select("name").eq("id", uni).single();
  const uniName = (uniRow as { name: string } | null)?.name ?? "Your institution";
  const { data: sems } = await sb.from("semesters").select("id,name").eq("university_id", uni).order("created_at", { ascending: false }).limit(1);
  const sem = ((sems ?? []) as { id: string; name: string }[])[0];

  if (!sem) {
    return (
      <Shell role="registry" active="/registry">
        <PageHeader title="Dashboard" sub={uniName} />
        <EmptyState
          title="No semester yet"
          sub="Create a semester, then import your rooms, lecturers, courses and classes."
          action={<Link href="/registry/settings" className={btnPrimaryCls}>Create a semester</Link>}
        />
      </Shell>
    );
  }

  const [lecturers, availability, sessions, versions, joins, log] = await Promise.all([
    sb.from("lecturers").select("id", { count: "exact", head: true }).eq("university_id", uni).eq("active", true),
    // Counted by the database: a list would stop at 1000 rows.
    sb.from("lecturers").select("id,lecturer_availability!inner(semester_id)", { count: "exact", head: true })
      .eq("university_id", uni).eq("active", true).eq("lecturer_availability.semester_id", sem.id),
    sb.from("sessions").select("id", { count: "exact", head: true }).eq("semester_id", sem.id),
    sb.from("timetable_versions").select("status,quality_score").eq("semester_id", sem.id).order("created_at", { ascending: false }),
    sb.from("join_requests").select("id", { count: "exact", head: true }).eq("university_id", uni).eq("status", "pending"),
    sb.from("change_log").select("id,action,created_at").eq("university_id", uni).order("created_at", { ascending: false }).limit(5),
  ]);

  const lecturerTotal = lecturers.count ?? 0;
  const submitted = availability.count ?? 0;
  const classCount = sessions.count ?? 0;
  const vers = (versions.data ?? []) as { status: string; quality_score: number | null }[];
  const latest = vers[0];
  const published = vers.some((v) => v.status === "published");
  const pending = joins.count ?? 0;
  const activity = (log.data ?? []) as { id: string; action: string; created_at: string }[];

  const steps = [
    { title: "Import classes", detail: classCount ? `${classCount} classes in ${sem.name}` : "No classes imported yet", href: "/registry/master", done: classCount > 0 },
    { title: "Collect availability", detail: `${submitted} of ${lecturerTotal} lecturers have marked periods`, href: "/registry/availability", done: submitted > 0 },
    { title: "Generate a draft", detail: latest ? `Latest is ${latest.status}${latest.quality_score != null ? `, ${latest.quality_score}% placed` : ""}` : "No draft yet", href: "/registry/generate", done: !!latest },
    { title: "Review and publish", detail: published ? "A timetable is published" : "Nothing published yet", href: "/registry/publish", done: published },
  ];
  // Availability is optional per lecturer, so never send someone back past a later step they finished.
  const next = steps.findIndex((s, i) => !s.done && steps.slice(i + 1).every((later) => !later.done));

  return (
    <Shell role="registry" active="/registry">
      <PageHeader title="Dashboard" sub={`${uniName} · ${sem.name}`} />

      <div className="grid gap-3 sm:grid-cols-3">
        <MetricCard label="Classes to place" value={String(classCount)} />
        <MetricCard label="Lecturers with availability limits" value={`${submitted} of ${lecturerTotal}`} sub="marked preferred or unavailable periods" />
        <Link href="/registry/members" className="rounded-xl hover:opacity-80">
          <MetricCard label="Join requests" value={String(pending)} sub="waiting for review" />
        </Link>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[3fr_2fr]">
        <section className="rounded-xl border border-cardline bg-card">
          <h2 className="border-b border-cardline px-5 py-3 text-[15px] font-bold text-heading">This semester</h2>
          <ol className="divide-y divide-cardline">
            {steps.map((s, i) => (
              <li key={s.title}>
                <Link href={s.href} className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-page">
                  <span
                    className={cn(
                      "grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs font-semibold tabular-nums",
                      s.done ? "border-ok-text bg-ok-bg text-ok-text" : i === next ? "border-primary text-primary" : "border-rule text-muted",
                    )}
                  >
                    {s.done ? <Check size={13} strokeWidth={3} aria-label="Done" /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-heading">{s.title}</span>
                    <span className="block text-[13px] text-muted">{s.detail}</span>
                  </span>
                  {i === next && <span className="shrink-0 text-[13px] font-semibold text-primary">Next step</span>}
                </Link>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-xl border border-cardline bg-card">
          <div className="flex items-center justify-between border-b border-cardline px-5 py-3">
            <h2 className="text-[15px] font-bold text-heading">Recent changes</h2>
            <Link href="/registry/audit" className="text-[13px] font-medium text-primary hover:underline">Audit log</Link>
          </div>
          {activity.length === 0 ? (
            <p className="px-5 py-4 text-[13px] text-muted">No changes logged yet.</p>
          ) : (
            <ul className="divide-y divide-cardline">
              {activity.map((a) => (
                <li key={a.id} className="flex items-baseline justify-between gap-3 px-5 py-3 text-[13px]">
                  <span className="min-w-0 text-heading">{a.action}</span>
                  <span className="shrink-0 text-xs text-muted">{new Date(a.created_at).toLocaleDateString()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Shell>
  );
}
