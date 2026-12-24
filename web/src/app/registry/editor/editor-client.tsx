"use client";

import { useMemo, useState } from "react";
import { Lock, Search } from "lucide-react";
import { Pill } from "@/components/ui";
import { btnPrimaryCls, btnSecondaryCls } from "@/components/ui";
import {
  TimetableCell,
  ClashPopover,
  type SlotStatus,
} from "@/components/timetable";
import { cn } from "@/lib/cn";
import { movePlacement, toggleLock, logChange } from "@/app/actions/editor";
import { checkRules, type RuleBook } from "@/lib/rules";
import type { EditorPlacement } from "./page";

const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_FULL = [
  "",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

interface Props {
  versionId: string;
  versionStatus: string;
  placements: EditorPlacement[];
  rules: RuleBook;
  days: number[];
  periodLabels: Record<string, string>;
}

export function EditorClient({
  versionId,
  placements: initial,
  rules,
  days,
  periodLabels,
}: Props) {
  const [items, setItems] = useState<EditorPlacement[]>(initial);
  const [selectedId, setSelectedId] = useState<string | null>(
    initial[0]?.id ?? null,
  );
  const [dragId, setDragId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedTick, setSavedTick] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [saveError, setSaveError] = useState("");
  function flashSaved() {
    setSavedTick(true);
    window.setTimeout(() => setSavedTick(false), 2000);
  }

  const periodIndexes = useMemo(() => {
    const per = new Map<number, number[]>();
    for (const key of Object.keys(periodLabels)) {
      const [d, p] = key.split(":").map(Number);
      if (!per.has(d)) per.set(d, []);
      per.get(d)!.push(p);
    }
    for (const v of per.values()) v.sort((a, b) => a - b);
    return per;
  }, [periodLabels]);

  // The same check runs before publishing, so what is red here is what would block it.
  const { statuses, reasons, violations } = useMemo(() => {
    const st: Record<string, SlotStatus> = Object.fromEntries(
      items.map((p) => [p.id, p.overrideReason ? "warn" : "ok"]),
    );
    const rs: Record<string, string> = Object.fromEntries(
      items.flatMap((p) => (p.overrideReason ? [[p.id, p.overrideReason]] : [])),
    );
    const { violations } = checkRules(
      rules,
      items.map((p) => ({
        session: p.sessionId,
        day: p.day,
        start: p.startPeriod,
        room: p.roomId,
        override: p.overrideReason,
      })),
    );
    for (const v of violations) {
      for (const i of v.placements) {
        const { id } = items[i];
        rs[id] = st[id] === "bad" ? `${rs[id]} ${v.message}` : v.message;
        st[id] = "bad";
      }
    }
    return { statuses: st, reasons: rs, violations };
  }, [items, rules]);

  const gridPeriods = useMemo(() => {
    const first = days[0];
    const idxs = periodIndexes.get(first ?? 1) ?? [];
    return idxs.map((pi) => ({
      index: pi,
      label: periodLabels[`${first}:${pi}`] ?? `P${pi}`,
    }));
  }, [days, periodIndexes, periodLabels]);

  const visible = (p: EditorPlacement) => {
    if (
      search &&
      !`${p.sessionKey} ${p.title} ${p.lecturer} ${p.roomCode}`
        .toLowerCase()
        .includes(search.toLowerCase())
    )
      return false;
    return true;
  };

  // Classes that run at the same time go in separate lanes of the day's column, so none is hidden.
  const columns = days.map((day) => {
    const lanes: number[] = [];
    const blocks = items
      .filter((p) => p.day === day && visible(p) && gridPeriods.some((g) => g.index === p.startPeriod))
      .sort((a, b) => a.startPeriod - b.startPeriod)
      .map((p) => {
        const free = lanes.findIndex((end) => end <= p.startPeriod);
        const lane = free === -1 ? lanes.length : free;
        lanes[lane] = p.startPeriod + p.length;
        return { p, lane, row: gridPeriods.findIndex((g) => g.index === p.startPeriod) };
      });
    return { day, lanes: Math.max(1, lanes.length), blocks };
  });
  const template = `104px ${columns.map((c) => `minmax(${c.lanes * 124}px, ${c.lanes}fr)`).join(" ")}`;
  const hovered = hoverId ? items.find((p) => p.id === hoverId) : null;

  async function dropOn(day: number, period: number) {
    if (!dragId) return;
    const p = items.find((i) => i.id === dragId);
    if (!p || p.locked) return;
    if (p.day === day && p.startPeriod === period) return setDragId(null);
    const before = { ...p };
    setItems((prev) =>
      prev.map((i) =>
        i.id === dragId ?
          { ...i, day, startPeriod: period, overrideReason: null }
        : i,
      ),
    );
    setDragId(null);
    setSaving(true);
    setSaveError("");
    const res = await movePlacement(dragId, day, period, p.roomId);
    if (res.error) {
      setItems((prev) => prev.map((i) => (i.id === before.id ? before : i)));
      setSaveError("That move was not saved. Try again.");
    } else
      await logChange(versionId, "move", before, {
        ...before,
        day,
        startPeriod: period,
      });
    setSaving(false);
  }

  async function toggleSelectedLock() {
    const sel = items.find((i) => i.id === selectedId);
    if (!sel) return;
    await toggleLock(sel.id, !sel.locked);
    setItems((prev) =>
      prev.map((i) => (i.id === sel.id ? { ...i, locked: !i.locked } : i)),
    );
  }

  const selected = items.find((i) => i.id === selectedId) ?? null;
  const badCount = Object.values(statuses).filter((s) => s === "bad").length;

  return (
    <div className="-mx-4 -my-5 md:-mx-8 md:-my-7">
      {/* top bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-cardline bg-card px-6 py-3">
        <h1 className="mr-4 text-[17px] font-bold text-heading">
          Timetable Editor
        </h1>
        <div className="relative">
          <Search
            size={15}
            aria-hidden
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="h-9 w-44 rounded-lg border border-cardline bg-card py-2 pl-8 pr-2.5 text-[13px] text-heading outline-none placeholder:text-muted focus:border-primary"
          />
        </div>
        <div className="ml-auto flex items-center gap-2">
          {saving && (
            <span className="text-xs text-muted" role="status">
              Saving…
            </span>
          )}
          {savedTick && (
            <span className="text-xs font-medium text-ok-text" role="status">
              Saved.
            </span>
          )}
          {saveError && !overrideOpen && (
            <span className="text-xs font-medium text-bad-text" role="alert">
              {saveError}
            </span>
          )}
          {badCount > 0 && (
            <Pill tone="bad">
              {badCount} clash{badCount === 1 ? "" : "es"}
            </Pill>
          )}
          <button
            onClick={toggleSelectedLock}
            className={`${btnSecondaryCls} !h-9 !border-cardline !text-heading`}
            disabled={!selected}
          >
            <Lock size={14} aria-hidden /> Lock
          </button>
          {badCount > 0 ? (
            <button
              className={`${btnPrimaryCls} !h-9`}
              onClick={() => {
                if (!selected || statuses[selected.id] !== "bad")
                  setSelectedId(items.find((i) => statuses[i.id] === "bad")!.id);
                setSaveError("");
                setOverrideOpen(true);
              }}
            >
              Override with a reason
            </button>
          ) : (
            <span className="text-xs text-muted">Moves save as you make them</span>
          )}
        </div>
      </div>

      <div className="flex gap-4 p-6">
        {/* grid */}
        <div className="min-w-0 flex-1">
          <div className="tt-scroll overflow-auto rounded-xl border border-cardline bg-card">
            <div
              className="grid min-w-max lg:min-w-full"
              style={{ gridTemplateColumns: template, gridTemplateRows: `36px repeat(${gridPeriods.length}, minmax(56px, auto))` }}
            >
              <div className="border-b border-rule" />
              {columns.map((c, ci) => (
                <div
                  key={c.day}
                  style={{ gridColumn: ci + 2 }}
                  className="row-start-1 border-b border-l border-b-rule border-l-cardline px-2 py-2 text-[13px] font-semibold text-heading"
                >
                  {DAY_NAMES[c.day] ?? `Day ${c.day}`}
                </div>
              ))}
              {gridPeriods.map((gp, pi) => (
                <div
                  key={gp.index}
                  style={{ gridRow: pi + 2 }}
                  className="col-start-1 whitespace-nowrap border-b border-cardline px-3 py-2 text-[12px] font-medium tabular-nums text-body"
                >
                  {gp.label}
                </div>
              ))}
              {gridPeriods.map((gp, pi) =>
                columns.map((c, ci) => (
                  <div
                    key={`${c.day}:${gp.index}`}
                    style={{ gridRow: pi + 2, gridColumn: ci + 2 }}
                    className={cn("border-b border-l border-cardline", dragId && "bg-lavender/40")}
                    onDragOver={(ev) => {
                      if (dragId) ev.preventDefault();
                    }}
                    onDrop={() => dropOn(c.day, gp.index)}
                  />
                )),
              )}
              {columns.map((c, ci) =>
                c.blocks.map(({ p, lane, row }) => (
                  <div
                    key={p.id}
                    draggable={!p.locked}
                    onDragStart={(ev) => {
                      ev.dataTransfer.setData("text/plain", p.id);
                      // Changing the block under the pointer during dragstart can cancel the drag.
                      window.setTimeout(() => setDragId(p.id), 0);
                    }}
                    onDragEnd={() => setDragId(null)}
                    onMouseEnter={() => setHoverId(p.id)}
                    onMouseLeave={() => setHoverId((h) => (h === p.id ? null : h))}
                    onFocus={() => setHoverId(p.id)}
                    onBlur={() => setHoverId((h) => (h === p.id ? null : h))}
                    style={{
                      gridColumn: ci + 2,
                      gridRow: `${row + 2} / span ${Math.min(p.length, gridPeriods.length - row)}`,
                      width: `${100 / c.lanes}%`,
                      marginLeft: `${(100 / c.lanes) * lane}%`,
                    }}
                    className={cn(
                      "relative z-10 min-w-0 p-1",
                      !p.locked && "cursor-grab",
                      dragId === p.id && "opacity-60",
                      // While dragging, blocks let the drop through to the period underneath.
                      dragId && "pointer-events-none",
                    )}
                  >
                    <TimetableCell
                      session={{
                        id: p.id,
                        courseCodes: p.courses.length ? p.courses : [p.sessionKey],
                        title: p.title,
                        lecturer: p.lecturer,
                        room: p.roomCode,
                        locked: p.locked,
                      }}
                      status={statuses[p.id] ?? "ok"}
                      reason={reasons[p.id]}
                      selected={selectedId === p.id}
                      onClick={() => setSelectedId(p.id)}
                    />
                    {hovered?.id === p.id && (statuses[p.id] === "bad" || statuses[p.id] === "warn") && (
                      <ClashPopover
                        tone={statuses[p.id] === "bad" ? "bad" : "warn"}
                        title={statuses[p.id] === "bad" ? "Hard clash" : "Overridden"}
                        reason={reasons[p.id] ?? ""}
                      />
                    )}
                  </div>
                )),
              )}
            </div>
          </div>
          <p className="mt-2 hidden text-xs text-muted lg:block">
            {DAY_FULL[days[0]]}–{DAY_FULL[days[days.length - 1]]} ·
            drag a block to move it, hover a red cell for the reason.
          </p>
        </div>
      </div>
      {overrideOpen && selected && (
        <div
          className="modal-backdrop fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
          onClick={() => setOverrideOpen(false)}
        >
          <div
            className="modal-panel w-full max-w-md rounded-xl border border-cardline bg-card p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold text-heading">
              Override a rule
            </h2>
            <p className="mt-1 text-[13px] text-body">
              {selected.sessionKey} breaks a rule: {reasons[selected.id]} You can
              override it, but you will need to give a reason.
            </p>
            <label
              className="mt-4 block text-[13px] font-medium text-heading"
              htmlFor="override-reason"
            >
              Reason for overriding (required)
            </label>
            <textarea
              id="override-reason"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              rows={3}
              className="mt-1.5 w-full rounded-lg border border-cardline bg-card px-3 py-2 text-[13px] text-heading outline-none focus:border-primary"
              placeholder="e.g. LT2 projector fixed after week 3"
            />
            <p className="mt-1 text-xs text-muted">
              This is saved in the change log.
            </p>
            {saveError && (
              <p role="alert" className="mt-2 text-[13px] text-bad-text">
                {saveError}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                className={`${btnSecondaryCls} !border-cardline !text-heading`}
                onClick={() => setOverrideOpen(false)}
              >
                Cancel
              </button>
              <button
                className={btnPrimaryCls}
                disabled={!overrideReason.trim()}
                onClick={async () => {
                  // The reason goes on every class in the clash, not just this one.
                  const ids = new Set(
                    violations
                      .map((v) => v.placements.map((i) => items[i]))
                      .filter((ps) => ps.some((p) => p.id === selected.id))
                      .flatMap((ps) => ps.map((p) => p.id)),
                  );
                  const reason = overrideReason.trim();
                  for (const p of items.filter((i) => ids.has(i.id))) {
                    const res = await movePlacement(
                      p.id,
                      p.day,
                      p.startPeriod,
                      p.roomId,
                      reason,
                    );
                    if (res.error) return setSaveError(res.error);
                    await logChange(versionId, `override: ${reason}`, p, p);
                    setItems((prev) =>
                      prev.map((i) =>
                        i.id === p.id ? { ...i, overrideReason: reason } : i,
                      ),
                    );
                  }
                  setOverrideOpen(false);
                  setOverrideReason("");
                  flashSaved();
                }}
              >
                Override and save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
