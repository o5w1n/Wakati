import { DAYS, PERIODS, WEEK, type ExampleClass } from "@/lib/example-week";
import { cn } from "@/lib/cn";

export const TONE: Record<ExampleClass["tone"], string> = {
  a: "bg-[#e3e8fb] border-[#bac5ee]",
  b: "bg-[#ddf0ea] border-[#aed6c9]",
  c: "bg-[#fbeedb] border-[#ebd0a3]",
  d: "bg-[#f4e4ef] border-[#dfbfd3]",
};

export function ClassBlock({ c, narrow }: { c: ExampleClass; narrow?: boolean }) {
  return (
    <>
      <span className="block truncate text-[11px] font-bold leading-tight text-heading">
        {c.code}
        {c.tag && !narrow ? <span className="font-medium text-body"> · {c.tag}</span> : null}
      </span>
      <span className="block truncate text-[11px] leading-tight text-body">{c.title}</span>
      <span className="block truncate text-[11px] leading-tight text-body">{c.lecturer}</span>
      <span className="block truncate text-[11px] font-bold leading-tight text-heading">{c.room}</span>
    </>
  );
}

/** A finished example week in the same cell layout the app uses. Parallel electives share a column. */
export function ExampleWeek() {
  return (
    <figure>
      <div className="tt-scroll overflow-x-auto rounded-xl border border-cardline bg-card shadow-[0_24px_48px_-32px_rgba(20,27,52,0.35)]">
        <div
          role="img"
          aria-label="Example week: eleven two-period classes placed Monday to Friday with no lecturer, room or student clashes. Two electives run side by side on Tuesday."
          className="grid min-w-[720px] grid-cols-[56px_repeat(5,1fr)] grid-rows-[36px_repeat(9,38px)]"
        >
          <div className="border-b border-rule" />
          {DAYS.map((d, i) => (
            <div key={d} style={{ gridColumn: i + 2 }} className="row-start-1 border-b border-l border-b-rule border-l-cardline px-2 py-2 text-[12px] font-semibold text-heading">
              {d}
            </div>
          ))}
          {PERIODS.map((t, p) => (
            <div key={t} style={{ gridRow: p + 2 }} className="col-start-1 border-b border-cardline px-2 py-1 text-[11px] tabular-nums text-muted">
              {t}
            </div>
          ))}
          {PERIODS.map((t, p) =>
            DAYS.map((d, i) => (
              <div key={`${d}${t}`} style={{ gridRow: p + 2, gridColumn: i + 2 }} className="border-b border-l border-cardline" />
            )),
          )}
          {WEEK.map((c, i) => {
            const pair = WEEK.filter((o) => o.day === c.day && o.start === c.start);
            return (
              <div
                key={c.id}
                style={{
                  gridColumn: c.day + 1,
                  gridRow: `${c.start + 1} / span 2`,
                  width: pair.length > 1 ? "50%" : undefined,
                  marginLeft: pair.indexOf(c) === 1 ? "50%" : undefined,
                  ["--i" as string]: i,
                }}
                className="settle min-w-0 p-[3px]"
              >
                <div className={cn("h-full overflow-hidden rounded-md border px-1.5 py-1", TONE[c.tone])}>
                  <ClassBlock c={c} narrow={pair.length > 1} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <figcaption className="mt-3 flex flex-col gap-2 text-[13px] sm:flex-row sm:items-start sm:justify-between sm:gap-8">
        <span className="max-w-xl rounded-lg border border-warn-text/25 bg-warn-bg px-3 py-2 text-warn-text">
          <strong className="font-semibold">CS 306 practical not placed.</strong> 90 students, but the largest lab seats
          40.
        </span>
        <span className="shrink-0 text-muted">Example data</span>
      </figcaption>
    </figure>
  );
}
