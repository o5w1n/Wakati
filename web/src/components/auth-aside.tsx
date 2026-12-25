import { ClassBlock, TONE } from "@/components/marketing/week";
import { DAYS, PERIODS, WEEK } from "@/lib/example-week";
import { cn } from "@/lib/cn";

/** The right half of the sign-in screens: three days of the example week. */
export function AuthAside({ title, body }: { title: string; body: string }) {
  return (
    <aside className="hidden flex-col justify-center gap-8 bg-sidebar px-10 py-12 md:flex lg:px-16">
      <div className="max-w-md">
        <p className="font-display text-2xl font-bold tracking-tight text-white">{title}</p>
        <p className="mt-2 text-[14px] leading-relaxed text-white/75">{body}</p>
      </div>
      <div aria-hidden className="grid max-w-md grid-cols-[48px_repeat(3,1fr)] grid-rows-[32px_repeat(6,40px)] overflow-hidden rounded-xl bg-card">
        {DAYS.slice(0, 3).map((d, i) => (
          <div key={d} style={{ gridColumn: i + 2 }} className="row-start-1 border-b border-l border-b-rule border-l-cardline px-2 py-1.5 text-[12px] font-semibold text-heading">
            {d}
          </div>
        ))}
        {PERIODS.slice(0, 6).map((t, p) => (
          <div key={t} style={{ gridRow: p + 2 }} className="col-start-1 border-b border-cardline px-1.5 py-1 text-[10px] tabular-nums text-muted">
            {t}
          </div>
        ))}
        {WEEK.filter((c) => c.day <= 3 && c.start <= 5).map((c) => {
          const pair = WEEK.filter((o) => o.day === c.day && o.start === c.start);
          return (
            <div
              key={c.id}
              style={{
                gridColumn: c.day + 1,
                gridRow: `${c.start + 1} / span 2`,
                width: pair.length > 1 ? "50%" : undefined,
                marginLeft: pair.indexOf(c) === 1 ? "50%" : undefined,
              }}
              className="min-w-0 p-[3px]"
            >
              <div className={cn("h-full overflow-hidden rounded-md border px-1.5 py-1", TONE[c.tone])}>
                <ClassBlock c={c} narrow={pair.length > 1} />
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
