import { connection } from "next/server";
import Link from "next/link";
import { Shell } from "@/components/shell";
import { PageHeader, StatusBadge } from "@/components/ui";
import { btnPrimaryCls, btnSecondaryCls } from "@/components/ui";
import { ActionForm } from "@/components/action-form";
import { supabaseServer } from "@/lib/supabase-server";
import { setVersionStatus, publishVersion } from "@/app/actions/publish";

export const instant = false;

export default async function Publish() {
  await connection();
  const sb = await supabaseServer();
  const { data: semesters } = await sb
    .from("semesters")
    .select("id,name")
    .order("created_at", { ascending: false });
  const sems = (semesters ?? []) as { id: string; name: string }[];
  const active = sems[0];
  if (!active) {
    return (
      <Shell role="registry" active="/registry/publish">
        <PageHeader title="Review & Publish" sub="No semester yet." />
      </Shell>
    );
  }
  const { data: versions } = await sb
    .from("timetable_versions")
    .select("id,status,quality_score,created_at,notes")
    .eq("semester_id", active.id)
    .order("created_at", { ascending: false });
  const vers = (versions ?? []) as {
    id: string;
    status: string;
    quality_score: number | null;
    created_at: string;
    notes: string | null;
  }[];
  const current = vers[0];

  async function submitForReview() {
    "use server";
    if (current) await setVersionStatus(current.id, "review");
  }
  async function backToDraft() {
    "use server";
    if (current) await setVersionStatus(current.id, "draft");
  }

  return (
    <Shell role="registry" active="/registry/publish">
      <PageHeader
        title="Review & Publish"
        sub={`${active.name}${current ? ` · ${current.status} · ${current.quality_score ?? "—"}% placed` : ""}`}
        actions={
          current?.status === "draft" ? (
            <form action={submitForReview}>
              <button className={btnPrimaryCls}>Submit for review →</button>
            </form>
          ) : current?.status === "review" ? (
            <>
              <form action={backToDraft}>
                <button className={btnSecondaryCls}>Back to draft</button>
              </form>
              <Link href="/registry/editor" className={btnSecondaryCls}>
                Open in editor
              </Link>
            </>
          ) : undefined
        }
      />

      <ol className="mb-6 flex items-center gap-0 text-[13px]">
        {(["Draft", "Under review", "Published"] as const).map((s, i) => {
          const idx = !current || current.status === "draft" ? 0 : current.status === "review" ? 1 : 2;
          const done = i < idx;
          const now = i === idx;
          return (
            <li key={s} className="flex items-center">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-medium ${
                  done
                    ? "border-primary bg-primary text-white"
                    : now
                    ? "border-primary text-primary"
                    : "border-cardline text-muted"
                }`}
              >
                {done ? "✓" : i + 1}
              </span>
              <span className={`mx-2 ${now ? "font-medium text-heading" : "text-muted"}`}>{s}</span>
              {i < 2 && <span className="mx-2 h-px w-10 bg-line sm:w-20" />}
            </li>
          );
        })}
      </ol>

      {current?.status === "review" && (
        <section className="mb-4 rounded-xl border border-cardline bg-card p-4">
          <h2 className="text-sm font-medium text-heading">Publish this version</h2>
          <p className="mt-0.5 text-[13px] text-body">
            It is checked for clashes first. Once published, lecturers and students can see it.
          </p>
          <ActionForm action={publishVersion.bind(null, current.id, active.id)} className="mt-3 space-y-3">
            <label className="flex items-center gap-2 text-[13px] text-heading">
              <input type="checkbox" name="accept_unplaced" className="h-4 w-4 accent-primary" />
              Publish even if some classes are not on the timetable
            </label>
            <button className={btnPrimaryCls}>Publish</button>
          </ActionForm>
        </section>
      )}

      {current?.status === "published" && (
        <div className="mb-4 border border-cardline border-l-4 border-l-primary bg-card p-4 text-[13px]">
          <span className="font-medium">Published.</span> Lecturers and students can now see their personal timetables.
          Previous versions are archived and restorable.
        </div>
      )}

      <section className="rounded-xl border border-cardline bg-card p-4">
        <div className="mb-3 text-sm font-medium text-heading">Version history</div>
        {vers.length === 0 ? (
          <p className="text-[13px] text-muted">No versions yet. Generate a draft from the Generate page.</p>
        ) : (
          vers.map((v) => (
            <div key={v.id} className="border-b border-cardline py-2.5 text-[13px] last:border-0">
              <div className="flex items-center justify-between">
                <span className="font-medium text-heading">{new Date(v.created_at).toLocaleString()}</span>
                <StatusBadge tone={v.status === "published" ? "ok" : v.status === "draft" ? "warn" : "neutral"}>
                  {v.status}
                </StatusBadge>
              </div>
              <div className="mt-0.5 text-muted">
                {v.quality_score ?? "—"}% placed
                {v.notes ? ` · ${v.notes}` : ""}
              </div>
            </div>
          ))
        )}
      </section>
    </Shell>
  );
}
