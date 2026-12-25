"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw } from "lucide-react";
import { checkRules } from "@/lib/rules";
import { DAYS, DEMO_CLASSES, DEMO_DAYS, DEMO_PERIODS, PERIODS, demoBook, toPlacement } from "@/lib/example-week";
import { ClassBlock, TONE } from "@/components/marketing/week";
import { cn } from "@/lib/cn";

const LENGTH = 2;

export function TryAMove() {
  const [classes, setClasses] = useState(DEMO_CLASSES);
  const [picked, setPicked] = useState("os");
  const [dragging, setDragging] = useState<string | null>(null);

  const { violations } = checkRules(demoBook, classes.map(toPlacement));
  const bad = new Set(violations.flatMap((v) => v.sessions));
  const selected = classes.find((c) => c.id === picked) ?? classes[0];

  function move(id: string, day: number, period: number) {
    const start = Math.min(period, DEMO_PERIODS - LENGTH + 1);
    setPicked(id);
    setClasses((all) => all.map((c) => (c.id === id ? { ...c, day, start } : c)));
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="tt-scroll overflow-x-auto rounded-xl border border-cardline bg-card">
        <div className="grid min-w-[560px] grid-cols-[56px_repeat(4,1fr)] grid-rows-[36px_repeat(6,44px)]">
          <div className="border-b border-rule" />
          {DAYS.slice(0, DEMO_DAYS).map((d, i) => (
            <div key={d} style={{ gridColumn: i + 2 }} className="row-start-1 border-b border-l border-b-rule border-l-cardline px-2 py-2 text-[12px] font-semibold text-heading">
              {d}
            </div>
          ))}
          {PERIODS.slice(0, DEMO_PERIODS).map((t, p) => (
            <div key={t} style={{ gridRow: p + 2 }} className="col-start-1 border-b border-cardline px-2 py-1 text-[11px] tabular-nums text-muted">
              {t}
            </div>
          ))}
          {PERIODS.slice(0, DEMO_PERIODS).map((t, p) =>
            DAYS.slice(0, DEMO_DAYS).map((d, i) => (
              <button
                key={`${d}${t}`}
                type="button"
                aria-label={`Move ${selected.code} to ${d} ${t}`}
                style={{ gridRow: p + 2, gridColumn: i + 2 }}
                className="border-b border-l border-cardline transition-colors hover:bg-lavender/60"
                onClick={() => move(picked, i + 1, p + 1)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => dragging && move(dragging, i + 1, p + 1)}
              />
            )),
          )}
          {classes.map((c) => {
            // Classes that now overlap on screen sit side by side so none is hidden.
            const lane = classes.filter((o) => o.day === c.day && Math.abs(o.start - c.start) < LENGTH);
            const at = lane.indexOf(c);
            return (
              <div
                key={c.id}
                style={{
                  gridColumn: c.day + 1,
                  gridRow: `${c.start + 1} / span ${LENGTH}`,
                  width: `${100 / lane.length}%`,
                  marginLeft: `${(100 / lane.length) * at}%`,
                }}
                className="pointer-events-none z-10 min-w-0 p-[3px]"
              >
                <button
                  type="button"
                  draggable
                  aria-pressed={picked === c.id}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", c.id);
                    // Changing the block under the pointer during dragstart can cancel the drag.
                    window.setTimeout(() => setDragging(c.id), 0);
                    setPicked(c.id);
                  }}
                  onDragEnd={() => setDragging(null)}
                  onClick={() => setPicked(c.id)}
                  className={cn(
                    "h-full w-full cursor-grab overflow-hidden rounded-md border px-1.5 py-1 text-left",
                    // While dragging, blocks must not catch the drop meant for the cell underneath.
                    dragging ? "pointer-events-none" : "pointer-events-auto",
                    bad.has(c.id) ? "hatch border-bad-text bg-bad-bg" : TONE[c.tone],
                    picked === c.id && "outline outline-2 outline-offset-1 outline-heading",
                  )}
                >
                  <ClassBlock c={c} narrow={lane.length > 1} />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-cardline bg-card p-4">
        <p className="text-[13px] text-body">
          Moving <strong className="font-semibold text-heading">{selected.code} {selected.title}</strong>
        </p>
        <div role="status" className="mt-3 flex-1">
          {violations.length === 0 ? (
            <p className="flex gap-2 text-[13px] font-medium text-ok-text">
              <CheckCircle2 size={16} aria-hidden className="mt-0.5 shrink-0" />
              No clashes. This week could be published.
            </p>
          ) : (
            <ul className="space-y-2">
              {violations.map((v) => (
                <li key={v.message} className="flex gap-2 text-[13px] font-medium text-bad-text">
                  <AlertTriangle size={16} aria-hidden className="mt-0.5 shrink-0" />
                  {v.message}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="mt-4 border-t border-cardline pt-3 text-xs text-muted">
          Try CS 301 on Thursday, or CS 307 on top of CS 415.
        </p>
        <button
          type="button"
          onClick={() => setClasses(DEMO_CLASSES)}
          className="btn-press mt-3 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-rule text-[13px] font-semibold text-heading hover:bg-page"
        >
          <RotateCcw size={14} aria-hidden /> Reset the week
        </button>
      </div>
    </div>
  );
}
