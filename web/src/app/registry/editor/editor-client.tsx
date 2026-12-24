"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, LockOpen, Redo2, Search, Undo2, X } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { DAY_NAMES } from "@/components/timetable";
import { Pill, btnPrimaryCls, btnSecondaryCls, inputCls } from "@/components/ui";
import { cn } from "@/lib/cn";
import { copyToDraft, saveChanges } from "@/app/actions/editor";
import { checkRules, slotOptions, type RuleBook, type SlotOption } from "@/lib/rules";
import type { SavedPlacement } from "@/lib/rules-data";

export interface ClassInfo {
  name: string;
  codes: string[];
  title: string;
  component: string;
  departments: string[];
}
/** One edit as [before, after] per class. Null means it was not on the timetable. */
type Edit = { label: string; rows: [SavedPlacement | null, SavedPlacement | null][]; reason?: string };
/** What is being placed: a class already on the grid, or one from the list. */
type Moving = { session: string; from: SavedPlacement | null };
type Blocked = { moving: Moving; option: SlotOption; swap: Edit | null };

const LANE = 118;
const smallBtn = `${btnSecondaryCls} !h-9 !px-3`;

const apply = (items: SavedPlacement[], rows: Edit["rows"]) => {
  const touched = new Set(rows.flatMap(([a, b]) => [a?.id, b?.id]));
  return [...items.filter((p) => !touched.has(p.id)), ...rows.flatMap(([, after]) => after ?? [])];
};
const fingerprint = (all: SavedPlacement[]) =>
  all.map((p) => [p.id, p.day, p.start, p.room, p.locked, p.override || null].join()).sort().join(";");
const invert = (e: Edit): Edit => ({ label: e.label, rows: e.rows.map(([a, b]) => [b, a]) });

export function EditorClient({
  semester,
  versionId,
  status,
  initial,
  book,
  classes,
  cohortNames,
  times,
}: {
  semester: string;
  versionId: string;
  status: string;
  initial: SavedPlacement[];
  book: RuleBook;
  classes: Record<string, ClassInfo>;
  cohortNames: Record<string, string>;
  times: Record<number, [string, string]>;
}) {
  const editable = status === "draft";
  const [items, setItems] = useState(initial);
  const [selected, setSelected] = useState<{ session: string; id: string | null } | null>(null);
  const [dragging, setDragging] = useState<Moving | null>(null);
  const [over, setOver] = useState<SlotOption | null>(null);
  const [view, setView] = useState("all");
  const [search, setSearch] = useState("");
  const [past, setPast] = useState<Edit[]>([]);
  const [future, setFuture] = useState<Edit[]>([]);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [excusing, setExcusing] = useState<SavedPlacement | null>(null);

  // Edits show at once and save one after another. If one fails, go back to what the server has.
  const saved = useRef(initial);
  const queue = useRef(Promise.resolve());
  const round = useRef(0);

  // Pages stay alive while hidden, so coming back can bring newer data for the same draft, or none at all.
  const router = useRouter();
  const visited = useRef(false);
  useEffect(() => {
    if (visited.current) router.refresh();
    visited.current = true;
  }, [router]);
  const received = useRef({ data: initial, whileSaving: false });
  useEffect(() => {
    const r = received.current;
    if (r.data === initial) return;
    if (pending > 0) {
      r.whileSaving = true;
      return;
    }
    r.data = initial;
    if (r.whileSaving) {
      // Read before the last save finished, so it may be missing that change.
      r.whileSaving = false;
      router.refresh();
    } else if (fingerprint(initial) !== fingerprint(saved.current)) {
      saved.current = initial;
      setItems(initial);
      setPast([]);
      setFuture([]);
    }
  }, [initial, pending, router]);

  const save = useCallback(
    (edit: Edit, action: string) => {
      setItems((all) => apply(all, edit.rows));
      setError("");
      setPending((n) => n + 1);
      const mine = round.current;
      queue.current = queue.current.then(async () => {
        if (mine === round.current) {
          const put = edit.rows.flatMap(([, after]) => after ?? []);
          const remove = edit.rows.flatMap(([before, after]) => (before && !after ? [before.id] : []));
          const res = await saveChanges(versionId, put, remove, action, edit.reason).catch(() => ({ error: "No connection, so the change was not saved. Try again." }));
          if (res.error) {
            round.current++;
            setItems(saved.current);
            setPast([]);
            setFuture([]);
            setError(res.error);
          } else saved.current = apply(saved.current, edit.rows);
        }
        setPending((n) => n - 1);
      });
    },
    [versionId],
  );
  function commit(edit: Edit) {
    setPast((p) => [...p, edit]);
    setFuture([]);
    save(edit, edit.label);
  }
  const undo = useCallback(() => {
    const last = past[past.length - 1];
    if (!last) return;
    setPast(past.slice(0, -1));
    setFuture((f) => [...f, last]);
    save(invert(last), `Undo: ${last.label}`);
  }, [past, save]);
  const redo = useCallback(() => {
    const next = future[future.length - 1];
    if (!next) return;
    setFuture(future.slice(0, -1));
    setPast((p) => [...p, next]);
    save(next, `Redo: ${next.label}`);
  }, [future, save]);

  const dialogOpen = blocked !== null || excusing !== null;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select");
      if (typing || dialogOpen || !(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) undo();
      else if (key === "y" || (key === "z" && e.shiftKey)) redo();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, dialogOpen]);

  // The check that runs before publishing, so what is red here is what would block it.
  const check = useMemo(() => checkRules(book, items), [book, items]);
  const problems = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const v of check.violations) for (const i of v.placements) out.set(items[i].id, [...(out.get(items[i].id) ?? []), v.message]);
    return out;
  }, [check, items]);

  const chosen = selected?.id ? items.find((p) => p.id === selected.id) : undefined;
  const chosenSession = selected && (selected.id === null || chosen) ? selected.session : null;
  const missing = new Map(check.unplaced.map((u) => [u.session, u.missing]));
  const focus: Moving | null = useMemo(
    () => dragging ?? (chosenSession ? { session: chosenSession, from: chosen ?? null } : null),
    [dragging, chosenSession, chosen],
  );
  const viewRoom = view.startsWith("room:") ? view.slice(5) : null;
  const others = useMemo(() => items.filter((p) => p.id !== focus?.from?.id), [items, focus]);
  const options = useMemo(
    () => (editable && focus ? slotOptions(book, others, focus.session, viewRoom ?? focus.from?.room ?? null) : []),
    [editable, focus, book, others, viewRoom],
  );
  const optionAt = useMemo(() => new Map(options.map((o) => [`${o.day}:${o.start}`, o])), [options]);

  const roomName = (id: string) => book.rooms[id]?.name ?? "Unknown room";
  const label = (session: string) => classes[session]?.name ?? "This class";
  const when = (day: number, start: number) => `${DAY_NAMES[day]} ${times[start]?.[0] ?? `P${start}`}`;
  const span = (session: string, start: number) => `${times[start]?.[0] ?? ""}–${times[start + book.sessions[session].length - 1]?.[1] ?? ""}`;

  function editTo(m: Moving, option: Pick<SlotOption, "day" | "start" | "room">, override: string | null): Edit {
    const after: SavedPlacement = { id: m.from?.id ?? crypto.randomUUID(), session: m.session, day: option.day, start: option.start, room: option.room, locked: false, override };
    const place = `${when(option.day, option.start)}, ${roomName(option.room)}`;
    return { label: `${m.from ? "Moved" : "Placed"} ${label(m.session)} to ${place}`, rows: [[m.from, after]] };
  }
  function land(m: Moving, option: SlotOption) {
    const { from } = m;
    if (from && (from.locked || (from.day === option.day && from.start === option.start && from.room === option.room))) return;
    if (option.problems.length > 0) return setBlocked({ moving: m, option, swap: swapFor(m, option) });
    const edit = editTo(m, option, null);
    commit(edit);
    setSelected({ session: m.session, id: edit.rows[0][1]!.id });
  }
  /** Trading places with the one class in the way, if both then fit. */
  function swapFor({ session, from }: Moving, option: SlotOption): Edit | null {
    const rest = items.filter((p) => p.id !== from?.id);
    const other = option.clashes.length === 1 ? rest[option.clashes[0]] : undefined;
    if (!from || !other || other.locked) return null;
    const without = rest.filter((p) => p.id !== other.id);
    const mine = slotOptions(book, without, session, from.room).find((o) => o.day === other.day && o.start === other.start);
    if (!mine || mine.problems.length > 0) return null;
    const moved = { ...from, day: mine.day, start: mine.start, room: mine.room, override: null };
    const theirs = slotOptions(book, [...without, moved], other.session, other.room).find((o) => o.day === from.day && o.start === from.start);
    if (!theirs || theirs.problems.length > 0) return null;
    return {
      label: `Swapped ${label(session)} and ${label(other.session)}`,
      rows: [[from, moved], [other, { ...other, day: theirs.day, start: theirs.start, room: theirs.room, override: null }]],
    };
  }
  /** The reason goes on every class in the clash, so it cannot excuse one that arrives later. */
  function overrideDrop({ moving, option }: Blocked, reason: string) {
    const edit = editTo(moving, option, reason);
    const rest = items.filter((p) => p.id !== moving.from?.id);
    for (const i of option.clashes) edit.rows.push([rest[i], { ...rest[i], override: rest[i].override || reason }]);
    commit({ ...edit, label: `Override: ${edit.label}`, reason });
    setSelected({ session: moving.session, id: edit.rows[0][1]!.id });
  }
  function excuse(p: SavedPlacement, reason: string) {
    const ids = new Set(check.violations.filter((v) => v.placements.some((i) => items[i].id === p.id)).flatMap((v) => v.placements.map((i) => items[i].id)));
    commit({ reason, label: `Override: kept ${label(p.session)} at ${when(p.day, p.start)}`, rows: items.filter((i) => ids.has(i.id)).map((i) => [i, { ...i, override: i.override || reason }]) });
  }
  function takeOff(p: SavedPlacement) {
    commit({ label: `Took ${label(p.session)} off ${when(p.day, p.start)}`, rows: [[p, null]] });
    setSelected({ session: p.session, id: null });
  }

  const inView = (session: string) => {
    const [kind, id] = [view.slice(0, view.indexOf(":")), view.slice(view.indexOf(":") + 1)];
    if (kind === "cohort") return book.cohorts[session].includes(id);
    if (kind === "lecturer") return book.sessions[session].lecturer === id;
    if (kind === "department") return classes[session].departments.includes(id);
    return true;
  };
  const matches = (session: string) => {
    const c = classes[session];
    return `${c.name} ${c.codes.join(" ")} ${c.title} ${book.sessions[session].lecturerName ?? ""}`.toLowerCase().includes(search.trim().toLowerCase());
  };
  const shown = items.filter(
    (p) => p.id === selected?.id || (inView(p.session) && (!viewRoom || p.room === viewRoom) && (matches(p.session) || roomName(p.room).toLowerCase().includes(search.trim().toLowerCase()))),
  );

  const days = Object.keys(book.days).map(Number).sort((a, b) => a - b);
  const periods = [...new Set(Object.values(book.days).flat())].sort((a, b) => a - b);
  // Classes at the same time sit in separate lanes of the day's column, so none is hidden.
  const columns = days.map((day) => {
    const lanes: number[] = [];
    const blocks = shown
      .filter((p) => p.day === day && periods.includes(p.start))
      .sort((a, b) => a.start - b.start || label(a.session).localeCompare(label(b.session)))
      .map((p) => {
        const free = lanes.findIndex((end) => end <= p.start);
        const lane = free === -1 ? lanes.length : free;
        lanes[lane] = p.start + book.sessions[p.session].length;
        return { p, lane, row: periods.indexOf(p.start) };
      });
    return { day, lanes: Math.max(1, lanes.length), blocks };
  });

  const dragProps = (m: Moving) => ({
    draggable: editable && !m.from?.locked,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData("text/plain", m.session);
      e.dataTransfer.effectAllowed = "move";
      setSelected({ session: m.session, id: m.from?.id ?? null });
      // Changing the block under the pointer during dragstart can cancel the drag.
      window.setTimeout(() => setDragging(m), 0);
    },
    onDragEnd: () => {
      setDragging(null);
      setOver(null);
    },
  });

  const list = Object.keys(classes).filter((s) => inView(s) && matches(s)).sort((a, b) => label(a).localeCompare(label(b)));
  const toPlace = list.filter((s) => missing.has(s));
  const onGrid = list.filter((s) => items.some((p) => p.session === s && (!viewRoom || p.room === viewRoom)));
  const clashCount = problems.size;
  const left = check.unplaced.reduce((n, u) => n + u.missing, 0);

  const named = (pairs: [string, string][]) => pairs.sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => <option key={id} value={id}>{name}</option>);
  const lecturers = new Map(Object.values(book.sessions).flatMap((s) => (s.lecturer ? [[`lecturer:${s.lecturer}`, s.lecturerName ?? "Lecturer"]] : [])));

  const classRow = (session: string, on: boolean) => {
    const c = classes[session];
    const mine = items.filter((p) => p.session === session);
    const at = on ? mine[0] : null;
    const isChosen = chosenSession === session && (on ? !!chosen : !chosen);
    return (
      <li key={`${session}${on}`}>
        <button
          type="button"
          {...dragProps({ session, from: at })}
          aria-pressed={isChosen}
          onClick={() => setSelected({ session, id: at?.id ?? null })}
          className={cn(
            "w-full rounded-lg border px-2.5 py-2 text-left transition-colors",
            isChosen ? "border-heading bg-page" : "border-cardline bg-card hover:border-rule",
            editable && !at?.locked && "cursor-grab",
          )}
        >
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[12px] font-bold text-heading">{c.name}</span>
            <span className="shrink-0 text-[11px] tabular-nums text-muted">
              {on ? `${when(at!.day, at!.start)}${mine.length > 1 ? ` +${mine.length - 1}` : ""}` : (missing.get(session) ?? 0) > 1 ? `${missing.get(session)} to place` : ""}
            </span>
          </span>
          <span className="block truncate text-[12px] text-body">{c.title || c.codes.join(" / ")}</span>
          <span className="block truncate text-[11px] text-muted">{book.sessions[session].lecturerName ?? "No lecturer yet"}</span>
        </button>
      </li>
    );
  };

  return (
    <div className="-mx-4 -my-5 flex flex-col md:-mx-8 md:-my-7 lg:h-[calc(100dvh-56px)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-cardline bg-card px-4 py-2.5">
        <div className="mr-2">
          <h1 className="text-[17px] font-bold leading-tight text-heading">Timetable editor</h1>
          <p className="text-xs text-muted">{semester} · {status}</p>
        </div>
        <select value={view} onChange={(e) => setView(e.target.value)} aria-label="Show" className={`${inputCls} !h-9 !w-52`}>
          <option value="all">All classes</option>
          <optgroup label="Programme and level">{named(Object.entries(cohortNames).map(([id, n]) => [`cohort:${id}`, n]))}</optgroup>
          <optgroup label="Lecturer">{named([...lecturers])}</optgroup>
          <optgroup label="Room">{named(Object.values(book.rooms).filter((r) => r.active !== false).map((r) => [`room:${r.id}`, r.name ?? r.id]))}</optgroup>
          <optgroup label="Department">{named([...new Set(Object.values(classes).flatMap((c) => c.departments))].map((d) => [`department:${d}`, d]))}</optgroup>
        </select>
        <div className="ml-auto flex items-center gap-2">
          {error ? (
            <span role="alert" className="max-w-sm text-xs font-medium text-bad-text">{error}</span>
          ) : (
            editable && <span role="status" className="text-xs text-muted">{pending > 0 ? "Saving…" : past.length > 0 ? "All changes saved" : "Changes save as you make them"}</span>
          )}
          {clashCount > 0 && <Pill tone="bad">{clashCount} in a clash</Pill>}
          {left > 0 && <Pill tone="warn">{left} not placed</Pill>}
          {clashCount + left === 0 && <Pill tone="ok">Ready to review</Pill>}
          {editable && (
            <>
              <button type="button" aria-label="Undo" title="Undo (Ctrl+Z)" className={smallBtn} disabled={past.length === 0} onClick={undo}><Undo2 size={15} aria-hidden /></button>
              <button type="button" aria-label="Redo" title="Redo (Ctrl+Y)" className={smallBtn} disabled={future.length === 0} onClick={redo}><Redo2 size={15} aria-hidden /></button>
            </>
          )}
        </div>
      </div>

      {!editable && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cardline bg-warn-bg px-4 py-2.5 text-[13px] text-warn-text">
          <p>
            {status === "published" ? "This timetable is published, so it can’t be edited here. Changes to a copy stay private until you publish it." : "This version is under review, so it can’t be edited here."}
          </p>
          <ActionForm action={copyToDraft.bind(null, versionId)}>
            <button className={smallBtn}>Edit a copy</button>
          </ActionForm>
        </div>
      )}

      <div className="grid min-h-0 flex-1 lg:grid-cols-[216px_minmax(0,1fr)_248px]">
        <aside
          aria-label="Classes"
          className={cn("flex min-h-0 flex-col border-b border-cardline bg-page lg:border-b-0 lg:border-r", dragging?.from && "bg-lavender/50")}
          onDragOver={(e) => dragging?.from && e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (dragging?.from) takeOff(dragging.from);
            // Taking it off removes the dragged block, so its dragend never fires.
            setDragging(null);
            setOver(null);
          }}
        >
          <div className="relative p-3 pb-2">
            <Search size={14} aria-hidden className="pointer-events-none absolute left-5.5 top-1/2 -translate-y-1/2 text-muted" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a class" aria-label="Find a class" className={`${inputCls} !h-9 !pl-8`} />
          </div>
          <div className="tt-scroll max-h-72 min-h-0 flex-1 overflow-y-auto px-3 pb-4 lg:max-h-none">
            {dragging?.from && <p className="mb-2 rounded-lg border border-dashed border-rule px-2.5 py-3 text-center text-[12px] text-body">Drop here to take it off the timetable</p>}
            <h2 className="pb-1.5 pt-1 text-[12px] font-semibold text-heading">Not placed{toPlace.length > 0 && ` (${toPlace.length})`}</h2>
            {toPlace.length > 0 ? <ul className="space-y-1.5">{toPlace.map((s) => classRow(s, false))}</ul> : <p className="text-[12px] text-muted">{search || view !== "all" ? "None here." : "Every class is on the timetable."}</p>}
            <h2 className="pb-1.5 pt-4 text-[12px] font-semibold text-heading">On the timetable{onGrid.length > 0 && ` (${onGrid.length})`}</h2>
            <ul className="space-y-1.5">{onGrid.map((s) => classRow(s, true))}</ul>
          </div>
        </aside>

        <div className="tt-scroll min-h-0 overflow-auto bg-card">
          <div
            className="grid min-w-full"
            style={{
              gridTemplateColumns: `60px ${columns.map((c) => `minmax(${c.lanes * LANE}px, ${c.lanes}fr)`).join(" ")}`,
              gridTemplateRows: `34px repeat(${periods.length}, minmax(54px, auto))`,
            }}
          >
            <div className="sticky left-0 top-0 z-30 border-b border-b-rule bg-card" />
            {columns.map((c, ci) => (
              <div key={c.day} style={{ gridColumn: ci + 2 }} className="sticky top-0 z-20 row-start-1 border-b border-l border-b-rule border-l-cardline bg-card px-2 py-1.5 text-[13px] font-semibold text-heading">
                {DAY_NAMES[c.day]}
              </div>
            ))}
            {periods.map((q, pi) => (
              <div key={q} style={{ gridRow: pi + 2 }} className="sticky left-0 z-20 col-start-1 border-b border-cardline bg-card px-2 py-1.5 text-[11px] tabular-nums text-muted">
                {times[q]?.[0] ?? `P${q}`}
              </div>
            ))}
            {periods.map((q, pi) =>
              columns.map((c, ci) => {
                const o = optionAt.get(`${c.day}:${q}`);
                const exists = book.days[c.day].includes(q);
                const isOver = !!dragging && !!o && over?.day === c.day && over.start === q;
                return (
                  <div
                    key={`${c.day}:${q}`}
                    data-slot={`${c.day}:${q}`}
                    data-state={dragging && o ? (o.problems.length > 0 ? "bad" : o.notes.length > 0 ? "warn" : "ok") : undefined}
                    style={{ gridRow: pi + 2, gridColumn: ci + 2 }}
                    className={cn(
                      "relative border-b border-l border-cardline",
                      !exists && "bg-page",
                      dragging && o && (o.problems.length > 0 ? "hatch bg-bad-bg/60" : o.notes.length > 0 ? "bg-warn-bg" : "bg-ok-bg"),
                    )}
                    onDragOver={(e) => {
                      if (!dragging || !o) return;
                      e.preventDefault();
                      if (over !== o) setOver(o);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragging && o) land(dragging, o);
                      setDragging(null);
                      setOver(null);
                    }}
                  >
                    {isOver && (
                      <div
                        role="status"
                        className={cn(
                          "pointer-events-none absolute top-0.5 z-40 w-[210px] rounded-lg border-2 bg-card p-2 text-[12px] leading-snug shadow-lg",
                          ci > columns.length / 2 ? "right-0.5" : "left-0.5",
                          o.problems.length > 0 ? "border-bad-text" : o.notes.length > 0 ? "border-warn-text" : "border-ok-text",
                        )}
                      >
                        <p className="font-semibold text-heading">{label(dragging.session)} · {roomName(o.room)}</p>
                        <p className="tabular-nums text-body">{DAY_NAMES[c.day]} {span(dragging.session, q)}</p>
                        {[...o.problems, ...o.notes].map((t) => <p key={t} className={cn("mt-1", o.problems.length > 0 ? "text-bad-text" : "text-warn-text")}>{t}</p>)}
                      </div>
                    )}
                  </div>
                );
              }),
            )}
            {columns.map((c, ci) =>
              c.blocks.map(({ p, lane, row }) => {
                const k = classes[p.session];
                const bad = problems.get(p.id);
                return (
                  <div
                    key={p.id}
                    style={{
                      gridColumn: ci + 2,
                      gridRow: `${row + 2} / span ${Math.min(book.sessions[p.session].length, periods.length - row)}`,
                      width: `${100 / c.lanes}%`,
                      marginLeft: `${(100 / c.lanes) * lane}%`,
                    }}
                    // While dragging, blocks let the drop through to the period underneath.
                    className={cn("z-10 min-w-0 p-[3px]", dragging && "pointer-events-none opacity-50")}
                  >
                    <button
                      type="button"
                      data-block={k.name}
                      {...dragProps({ session: p.session, from: p })}
                      aria-pressed={selected?.id === p.id}
                      title={(bad ?? (p.override ? [`Overridden: ${p.override}`] : [])).join(" ") || undefined}
                      onClick={() => setSelected({ session: p.session, id: p.id })}
                      className={cn(
                        "relative flex h-full w-full flex-col overflow-hidden rounded-md border px-2 py-1.5 text-left",
                        bad ? "hatch border-bad-text bg-bad-bg" : p.override ? "border-warn-text/50 bg-warn-bg" : "border-rule bg-[#eff1f8] hover:bg-lavender",
                        editable && !p.locked && "cursor-grab",
                        selected?.id === p.id && "outline outline-2 outline-offset-1 outline-heading",
                      )}
                    >
                      <span className="flex items-center gap-1 text-[12px] font-bold leading-tight text-heading">
                        <span className="truncate">{k.codes.join(" / ")}</span>
                        {p.locked && <Lock size={11} aria-label="Locked" className="ml-auto shrink-0" />}
                      </span>
                      <span className="truncate text-[11px] leading-tight text-body">{k.title}</span>
                      <span className="truncate text-[11px] leading-tight text-body">{book.sessions[p.session].lecturerName ?? "No lecturer yet"}</span>
                      <span className="truncate text-[11px] font-semibold leading-tight text-heading">{roomName(p.room)}</span>
                    </button>
                  </div>
                );
              }),
            )}
          </div>
        </div>

        <aside aria-label="Selected class" className="tt-scroll min-h-0 overflow-y-auto border-t border-cardline bg-card p-4 lg:border-l lg:border-t-0">
          {chosenSession ? (
            <Details
              key={selected?.id ?? chosenSession}
              book={book}
              info={classes[chosenSession]}
              session={chosenSession}
              placement={chosen}
              others={others}
              cohorts={book.cohorts[chosenSession].map((c) => cohortNames[c]).filter(Boolean)}
              problems={chosen ? problems.get(chosen.id) : undefined}
              options={options}
              editable={editable}
              when={chosen ? `${DAY_NAMES[chosen.day]} ${span(chosenSession, chosen.start)}` : ""}
              slotLabel={(o) => `${DAY_NAMES[o.day]} ${span(chosenSession, o.start)}`}
              onClose={() => setSelected(null)}
              onPick={(o) => land({ session: chosenSession, from: chosen ?? null }, o)}
              onRoom={(room) => {
                const o = chosen && slotOptions(book, others, chosenSession, room).find((x) => x.day === chosen.day && x.start === chosen.start);
                if (!chosen || !o) return;
                if (o.room === room) return land({ session: chosenSession, from: chosen }, o);
                // slotOptions would pick another room; the person asked for this one, so say what is wrong with it.
                const near = [{ ...chosen, room, override: null }, ...others];
                const broken = checkRules(book, near).violations.filter((v) => v.placements.includes(0));
                const clashes = [...new Set(broken.flatMap((v) => v.placements))].filter((i) => i > 0).map((i) => i - 1);
                setBlocked({ moving: { session: chosenSession, from: chosen }, option: { ...o, room, problems: broken.map((v) => v.message), clashes }, swap: null });
              }}
              onLock={() => chosen && commit({ label: `${chosen.locked ? "Unlocked" : "Locked"} ${label(chosen.session)}`, rows: [[chosen, { ...chosen, locked: !chosen.locked }]] })}
              onRemove={() => chosen && takeOff(chosen)}
              onExcuse={() => chosen && setExcusing(chosen)}
            />
          ) : (
            <div className="text-[13px] text-body">
              <h2 className="text-[15px] font-bold text-heading">Nothing selected</h2>
              <p className="mt-1.5">Select a class to see its details{editable && " and every time it could move to"}.</p>
              {editable && (
                <ul className="mt-4 space-y-2 text-[12px]">
                  <li className="flex items-center gap-2"><span className="h-4 w-4 rounded border border-ok-text/30 bg-ok-bg" /> Fits</li>
                  <li className="flex items-center gap-2"><span className="h-4 w-4 rounded border border-warn-text/30 bg-warn-bg" /> Fits, but goes against a preference</li>
                  <li className="flex items-center gap-2"><span className="hatch h-4 w-4 rounded border border-bad-text/30 bg-bad-bg" /> Breaks a rule</li>
                  <li className="pt-1 text-muted">These colours appear while you drag a class.</li>
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>

      {blocked && (
        <ReasonDialog
          title={`${label(blocked.moving.session)} doesn’t fit there`}
          problems={blocked.option.problems}
          swap={blocked.swap?.label.replace("Swapped", "Swap")}
          onSwap={() => {
            commit(blocked.swap!);
            setBlocked(null);
          }}
          onCancel={() => setBlocked(null)}
          onConfirm={(reason) => {
            overrideDrop(blocked, reason);
            setBlocked(null);
          }}
        />
      )}
      {excusing && (
        <ReasonDialog
          title={`Keep ${label(excusing.session)} where it is?`}
          problems={problems.get(excusing.id) ?? []}
          onCancel={() => setExcusing(null)}
          onConfirm={(reason) => {
            excuse(excusing, reason);
            setExcusing(null);
          }}
        />
      )}
    </div>
  );
}

function Details({
  book, info, session, placement, others, cohorts, problems, options, editable, when, slotLabel, onClose, onPick, onRoom, onLock, onRemove, onExcuse,
}: {
  book: RuleBook;
  info: ClassInfo;
  session: string;
  placement?: SavedPlacement;
  others: SavedPlacement[];
  cohorts: string[];
  problems?: string[];
  options: SlotOption[];
  editable: boolean;
  when: string;
  slotLabel: (o: SlotOption) => string;
  onClose: () => void;
  onPick: (o: SlotOption) => void;
  onRoom: (room: string) => void;
  onLock: () => void;
  onRemove: () => void;
  onExcuse: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const s = book.sessions[session];
  const good = options
    .filter((o) => o.problems.length === 0 && !(o.day === placement?.day && o.start === placement.start))
    .sort((a, b) => a.cost - b.cost || a.start - b.start);
  // Equally good times are offered one per day first, so the short list is not five slots on Monday.
  const turn = new Map<SlotOption, number>();
  const seen = new Map<string, number>();
  for (const o of good) {
    const k = `${o.cost}:${o.day}`;
    turn.set(o, seen.get(k) ?? 0);
    seen.set(k, turn.get(o)! + 1);
  }
  good.sort((a, b) => a.cost - b.cost || turn.get(a)! - turn.get(b)! || a.day - b.day);
  const busy = new Set(
    placement ? others.filter((p) => p.day === placement.day && p.start < placement.start + s.length && placement.start < p.start + book.sessions[p.session].length).map((p) => p.room) : [],
  );
  const roomNote = (r: RuleBook["rooms"][string]) =>
    r.capacity < s.expected ? "too small" : s.roomType !== "any" && r.type !== s.roomType ? "wrong type" : busy.has(r.id) ? "taken" : "free";
  const fact = (name: string, value: string) => (
    <div className="flex justify-between gap-3 py-1">
      <dt className="shrink-0 text-muted">{name}</dt>
      <dd className="text-right text-heading">{value}</dd>
    </div>
  );
  return (
    <div className="text-[13px]">
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-[15px] font-bold leading-tight text-heading">{info.name}</h2>
        <button type="button" aria-label="Close details" onClick={onClose} className="-mr-1 -mt-1 grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-page"><X size={15} aria-hidden /></button>
      </div>
      <p className="mt-0.5 text-body">{info.title}</p>
      {problems && (
        <div className="mt-3 rounded-lg bg-bad-bg p-2.5 text-[12px] leading-snug text-bad-text">
          {problems.map((t) => <p key={t} className="[&+p]:mt-1.5">{t}</p>)}
          {editable && <button type="button" onClick={onExcuse} className="mt-2 font-semibold underline">Keep it and give a reason</button>}
        </div>
      )}
      {!problems && placement?.override && <p className="mt-3 rounded-lg bg-warn-bg p-2.5 text-[12px] leading-snug text-warn-text">Overridden: {placement.override}</p>}
      <dl className="mt-3 divide-y divide-cardline border-y border-cardline">
        {fact("Time", placement ? when : "Not placed")}
        {fact("Lecturer", s.lecturerName ?? "None yet")}
        {fact("Students", String(s.expected))}
        {fact("Type", `${info.component}, ${s.length} period${s.length === 1 ? "" : "s"}`)}
        {cohorts.length > 0 && fact("Taken by", cohorts.join(", "))}
        {s.group && fact("Group", s.group)}
      </dl>
      {placement && (
        <div className="mt-3">
          <label htmlFor="placement-room" className="mb-1 block font-medium text-heading">Room</label>
          <select id="placement-room" className={`${inputCls} !h-9`} value={placement.room} disabled={!editable || placement.locked} onChange={(e) => onRoom(e.target.value)}>
            {Object.values(book.rooms)
              .filter((r) => r.active !== false || r.id === placement.room)
              .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""))
              .map((r) => <option key={r.id} value={r.id}>{r.name} · {r.capacity} seats{r.id === placement.room ? "" : ` · ${roomNote(r)}`}</option>)}
          </select>
        </div>
      )}
      {editable && placement && (
        <div className="mt-3 flex gap-2">
          <button type="button" className={`${smallBtn} flex-1`} onClick={onLock}>
            {placement.locked ? <LockOpen size={14} aria-hidden /> : <Lock size={14} aria-hidden />} {placement.locked ? "Unlock" : "Lock"}
          </button>
          <button type="button" className={`${smallBtn} flex-1`} disabled={placement.locked} onClick={onRemove}>Take off</button>
        </div>
      )}
      {editable && placement?.locked && <p className="mt-2 text-[12px] text-muted">Locked classes stay put here and when you generate again.</p>}
      {editable && !placement?.locked && (
        <section className="mt-5">
          <h3 className="font-semibold text-heading">{placement ? "Other times that work" : "Times that work"}</h3>
          {good.length === 0 ? (
            <p className="mt-1.5 text-[12px] text-body">None. Drag it onto the grid to see what is in the way at each time.</p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {(showAll ? good : good.slice(0, 5)).map((o) => (
                <li key={`${o.day}:${o.start}`}>
                  <button type="button" onClick={() => onPick(o)} className="w-full rounded-lg border border-cardline px-2.5 py-1.5 text-left hover:border-rule hover:bg-page">
                    <span className="flex justify-between gap-2 font-medium tabular-nums text-heading">
                      <span>{slotLabel(o)}</span>
                      <span className="truncate">{book.rooms[o.room].name}</span>
                    </span>
                    {o.notes.length > 0 && <span className="block text-[11px] leading-snug text-warn-text">{o.notes.join(" ")}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {good.length > 5 && <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 text-[12px] font-medium text-primary hover:underline">{showAll ? "Show fewer" : `Show all ${good.length}`}</button>}
        </section>
      )}
    </div>
  );
}

function ReasonDialog({
  title, problems, swap, onSwap, onCancel, onConfirm,
}: {
  title: string;
  problems: string[];
  swap?: string;
  onSwap?: () => void;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="reason-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => e.target === ref.current && onCancel()}
      className="modal-panel m-auto w-full max-w-md rounded-xl border border-cardline bg-card p-0 text-[13px] text-body backdrop:bg-black/40"
    >
      <form
        className="p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason.trim()) onConfirm(reason.trim());
        }}
      >
        <h2 id="reason-title" className="text-base font-bold text-heading">{title}</h2>
        <ul className="mt-2 space-y-1 text-bad-text">{problems.map((t) => <li key={t}>{t}</li>)}</ul>
        {swap && (
          <button type="button" onClick={onSwap} className={`${btnSecondaryCls} mt-4 w-full`}>{swap}</button>
        )}
        <label className="mt-4 block font-medium text-heading" htmlFor="override-reason">{swap ? "Or keep both there, with a reason" : "To do it anyway, give a reason"}</label>
        <textarea
          id="override-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="e.g. The two classes are taught together"
          className="mt-1.5 w-full rounded-lg border border-cardline bg-card px-3 py-2 text-[13px] text-heading outline-none placeholder:text-muted focus:border-heading"
        />
        <p className="mt-1 text-xs text-muted">Saved in the audit log.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={btnSecondaryCls} onClick={onCancel}>Cancel</button>
          <button type="submit" className={btnPrimaryCls} disabled={!reason.trim()}>Override</button>
        </div>
      </form>
    </dialog>
  );
}
