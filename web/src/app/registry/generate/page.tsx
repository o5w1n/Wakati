import Link from "next/link";
import { connection } from "next/server";
import { CheckCircle2, AlertTriangle, Play } from "lucide-react";
import { Shell } from "@/components/shell";
import { PageHeader, StatusBadge } from "@/components/ui";
import { btnPrimaryCls } from "@/components/ui";
import { supabaseServer } from "@/lib/supabase-server";
import { ActionForm } from "@/components/action-form";
import { precheck } from "@/lib/rules";
import { loadRuleBook } from "@/lib/rules-data";
import { queueSolveJob } from "@/app/actions/solve";

export const instant = false;

export default async function Generate() {
  await connection();
  const sb = await supabaseServer();
  const { data: semesters } = await sb
    .from("semesters")
    .select("id,name,status")
    .order("created_at", { ascending: false });
  const sems = (semesters ?? []) as { id: string; name: string; status: string }[];
  const active = sems[0];
  const {
    data: { user },
  } = await sb.auth.getUser();
  const { data: me } = user
    ? await sb.from("profiles").select("university_id").eq("id", user.id).single()
    : { data: null };
  const uni = (me as { university_id: string } | null)?.university_id;

  let checks: { fatal: string[]; warnings: string[] } = { fatal: [], warnings: [] };
  if (active && uni) {
    try {
      checks = precheck(await loadRuleBook(sb, uni, active.id));
    } catch {
      checks = { fatal: ["Could not read this semester’s data. Reload the page to try again."], warnings: [] };
    }
  }
  const { data: jobs } = active
    ? await sb
        .from("solve_jobs")
        .select("id,status,progress,quality_score,conflict_report,error,created_at")
        .eq("semester_id", active.id)
        .order("created_at", { ascending: false })
        .limit(1)
    : { data: null };
  const latest = (
    (jobs ?? []) as {
      id: string;
      status: string;
      progress: number;
      quality_score: number | null;
      conflict_report: { session_key: string; missing?: number; reason: string }[] | null;
      error: string | null;
      created_at: string;
    }[]
  )[0];
  const { fatal, warnings } = checks;

  return (
    <Shell role="registry" active="/registry/generate">
      <PageHeader
        title="Generate"
        sub={active ? `${active.name} · ${active.status}` : "No semester yet — create one in Settings."}
        actions={
          active && fatal.length === 0 ? (
            <ActionForm action={queueSolveJob.bind(null, active.id)}>
              <button className={btnPrimaryCls}>
                <Play size={15} /> Run solver
              </button>
            </ActionForm>
          ) : undefined
        }
      />

      {!active ? (
        <p className="rounded-xl border border-dashed border-cardline bg-card p-6 text-center text-[13px] text-muted">
          Create a semester in Settings to start generating timetables.
        </p>
      ) : (
        <div className="space-y-4">
          <section className="rounded-xl border border-cardline bg-card">
            <div className="border-b border-cardline px-4 py-2.5 text-sm font-medium text-heading">
              Pre-check
            </div>
            <ul className="px-4 py-2">
              {[...fatal, ...warnings].map((text, i) => (
                <li key={text} className="flex items-start gap-2 py-2 text-[13px]">
                  <AlertTriangle size={15} aria-hidden className={`mt-0.5 shrink-0 ${i < fatal.length ? "text-bad-text" : "text-warn-text"}`} />
                  <span className="text-heading">{text}</span>
                </li>
              ))}
              {fatal.length + warnings.length === 0 && (
                <li className="flex items-start gap-2 py-2 text-[13px]">
                  <CheckCircle2 size={15} aria-hidden className="mt-0.5 shrink-0 text-ok-text" />
                  <span className="text-body">No problems found in the imported data.</span>
                </li>
              )}
            </ul>
            {fatal.length > 0 && (
              <p className="border-t border-cardline px-4 py-2 text-[13px] text-muted">
                Fix the items marked in red before running the solver.
              </p>
            )}
            {fatal.length === 0 && warnings.length > 0 && (
              <p className="border-t border-cardline px-4 py-2 text-[13px] text-muted">
                You can still run the solver. Classes that cannot fit are left out and listed with the reason.
              </p>
            )}
          </section>

          <section className="rounded-xl border border-cardline bg-card">
            <div className="flex items-center justify-between border-b border-cardline px-4 py-2.5">
              <span className="text-sm font-medium text-heading">
                {latest ? `Latest run — ${latest.status}` : "No runs yet"}
              </span>
              {latest?.quality_score != null && (
                <StatusBadge tone={latest.quality_score < 100 ? "warn" : "ok"}>{latest.quality_score}% placed</StatusBadge>
              )}
            </div>
            <div className="px-4 py-3">
              {latest ? (
                <>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-page">
                    <div
                      className="h-1.5 w-full origin-left bg-primary transition-transform duration-300 ease-[var(--ease-out)]"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(100, latest.progress)) / 100})` }}
                    />
                  </div>
                  <div className="mt-2 text-xs text-muted">
                    {latest.status === "queued" && "Queued — building your timetable."}
                    {latest.status === "running" && "Building your timetable. This can take a few minutes."}
                    {latest.status === "done" &&
                      (latest.quality_score != null
                        ? `Done. ${latest.quality_score}% of classes are on the timetable.`
                        : "Done.")}
                    {latest.status === "failed" &&
                      (latest.error ?? "The run failed. Try again.")}
                  </div>
                  {latest.conflict_report && latest.conflict_report.length > 0 && (
                    <div className="mt-3 border-t border-cardline pt-3">
                      <div className="text-[13px] font-medium text-heading">
                        Conflict report
                      </div>
                      <ul className="mt-1 space-y-1.5">
                        {latest.conflict_report.map((c) => (
                          <li key={`${c.session_key} ${c.reason}`} className="bg-warn-bg px-2.5 py-2 text-[13px]">
                            <span className="font-mono text-xs font-semibold text-warn-text">{c.session_key}</span>
                            <span className="text-warn-text">
                              {(c.missing ?? 0) > 1 ? ` (${c.missing} classes)` : ""}: {c.reason}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <Link
                        href="/registry/editor"
                        className="mt-3 inline-block text-[13px] text-primary hover:underline"
                      >
                        Open in editor to place by hand →
                      </Link>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-[13px] text-muted">
                  Run the solver to generate your first draft. The Python worker in solver/ picks up queued jobs.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </Shell>
  );
}
