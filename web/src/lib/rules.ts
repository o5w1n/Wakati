/**
 * The hard rules H1-H12 for the editor, the publish check and the pre-check.
 * solver/rules.py is the same thing for the solver, and explains who has to attend what. Both are tested
 * against solver/tests/cases.json: change a rule in one, add a case, and the other fails until it matches.
 */

export interface RuleSession {
  id: string;
  name?: string;
  courses: string[];
  length?: number;
  times?: number;
  roomType?: string;
  expected?: number;
  lecturer?: string | null;
  lecturerName?: string | null;
  group?: string | null;
}
export interface RuleRoom {
  id: string;
  name?: string;
  capacity: number;
  type: string;
  active?: boolean;
}
export interface RuleData {
  /** [day, period] */
  grid: [number, number][];
  rooms: RuleRoom[];
  sessions: RuleSession[];
  electives: string[];
  /** course -> cohorts that take it */
  cohorts: Record<string, string[]>;
  students: { cohort: string | null; courses: string[] }[];
  /** [lecturer, day, period] */
  unavailable: [string, number, number][];
  /** [day, period, room or null for every room] */
  blocked: [number, number, string | null][];
  /** [lecturer, day, period]. Only the editor's suggestions use this and prefs. */
  preferred?: [string, number, number][];
  /** Preference rules that are switched on. */
  prefs?: Record<string, RulePref>;
}
export interface RulePref {
  weight: number;
  limit?: number | null;
}
export interface RulePlacement {
  session: string;
  day: number;
  start: number;
  room: string;
  override?: string | null;
}
export interface Violation {
  rule: string;
  message: string;
  /** Indexes into the placements that were checked. */
  placements: number[];
  sessions: string[];
}
type StudentClash = { rule: "H3" | "H4"; shared: number };

/** Plain data, so the server can prepare it once and hand it to the editor without any student's details. */
export interface RuleBook {
  sessions: Record<string, Required<RuleSession>>;
  rooms: Record<string, RuleRoom>;
  days: Record<number, number[]>;
  unavailable: string[];
  blocked: string[];
  clashes: Record<string, Record<string, StudentClash>>;
  /** session -> cohorts with someone in it */
  cohorts: Record<string, string[]>;
  preferred: string[];
  prefs: Record<string, RulePref>;
}

const words = (s: string) => s.replaceAll("_", " ");
const slotKey = (day: number, period: number, who: string | null = null) => `${day}:${period}:${who ?? "*"}`;
const intersects = <T,>(a: Set<T>, b: Set<T>) => [...a].some((x) => b.has(x));

export function buildRuleBook(data: RuleData): RuleBook {
  const electives = new Set(data.electives);
  const choosers = new Map<string, Set<number>>();
  const chooserCohorts = new Map<string, Set<string>>();
  data.students.forEach((st, i) => {
    for (const c of st.courses) {
      if (!electives.has(c)) continue;
      choosers.set(c, (choosers.get(c) ?? new Set()).add(i));
      if (st.cohort) chooserCohorts.set(c, (chooserCohorts.get(c) ?? new Set()).add(st.cohort));
    }
  });

  const people = data.sessions.map((s) => ({
    id: s.id,
    courses: new Set(s.courses),
    group: (s.group ?? "").trim().toLowerCase(),
    elective: s.courses.length > 0 && s.courses.every((c) => electives.has(c)),
    cohorts: new Set(s.courses.flatMap((c) => [...(data.cohorts[c] ?? []), ...(chooserCohorts.get(c) ?? [])])),
    choosers: new Set(s.courses.flatMap((c) => [...(choosers.get(c) ?? [])])),
  }));
  const clashes: RuleBook["clashes"] = {};
  for (let i = 0; i < people.length; i++) {
    for (let j = i + 1; j < people.length; j++) {
      const a = people[i];
      const b = people[j];
      const rule = a.elective && b.elective ? "H4" : "H3";
      const shared = [...a.choosers].filter((x) => b.choosers.has(x)).length;
      const clash = intersects(a.courses, b.courses)
        ? !(a.group && b.group && a.group !== b.group)
        : shared > 0 || (rule === "H3" && intersects(a.cohorts, b.cohorts));
      if (!clash) continue;
      (clashes[a.id] ??= {})[b.id] = { rule, shared };
      (clashes[b.id] ??= {})[a.id] = { rule, shared };
    }
  }

  const days: RuleBook["days"] = {};
  for (const [d, p] of data.grid) (days[d] ??= []).push(p);
  for (const d of Object.keys(days)) days[Number(d)].sort((a, b) => a - b);
  return {
    sessions: Object.fromEntries(
      data.sessions.map((s) => [
        s.id,
        {
          id: s.id, name: s.name ?? s.id, courses: s.courses, length: s.length ?? 2, times: s.times ?? 1,
          roomType: s.roomType ?? "lecture", expected: s.expected ?? 0, lecturer: s.lecturer ?? null,
          lecturerName: s.lecturerName ?? s.lecturer ?? null, group: s.group ?? null,
        },
      ])
    ),
    rooms: Object.fromEntries(data.rooms.map((r) => [r.id, r])),
    days,
    unavailable: data.unavailable.map(([who, d, p]) => slotKey(d, p, who)),
    blocked: data.blocked.map(([d, p, r]) => slotKey(d, p, r)),
    clashes,
    cohorts: Object.fromEntries(people.map((p) => [p.id, [...p.cohorts]])),
    preferred: (data.preferred ?? []).map(([who, d, p]) => slotKey(d, p, who)),
    prefs: data.prefs ?? {},
  };
}

const fits = (book: RuleBook, day: number, start: number, length: number) =>
  Array.from({ length }, (_, j) => start + j).every((p) => book.days[day]?.includes(p));

export function checkRules(book: RuleBook, placements: RulePlacement[]) {
  const violations: Violation[] = [];
  const overridden: Violation[] = [];
  const unavailable = new Set(book.unavailable);
  const blocked = new Set(book.blocked);
  const roomName = (id: string) => book.rooms[id]?.name ?? (book.rooms[id] ? id : "An unknown room");
  const report = (rule: string, message: string, idx: number[]) => {
    // Every class in a clash needs a reason, so an old reason cannot excuse a class that moves in later.
    const target = idx.every((i) => placements[i].override) ? overridden : violations;
    target.push({ rule, message, placements: idx, sessions: [...new Set(idx.map((i) => placements[i].session))].sort() });
  };

  const at = new Map<string, number[]>();
  const bySession = new Map<string, number[]>();
  placements.forEach((p, i) => {
    const s = book.sessions[p.session];
    if (!s) return;
    bySession.set(p.session, [...(bySession.get(p.session) ?? []), i]);
    const periods = Array.from({ length: s.length }, (_, j) => p.start + j);
    for (const q of periods) at.set(slotKey(p.day, q), [...(at.get(slotKey(p.day, q)) ?? []), i]);

    if (!fits(book, p.day, p.start, s.length)) report("H9", `${s.name} needs ${s.length} periods in a row and does not fit there.`, [i]);
    const room = book.rooms[p.room];
    if (!room || room.active === false) report("H12", `${s.name}: ${roomName(p.room)} is not in use.`, [i]);
    else if (room.capacity < s.expected) report("H6", `${s.name}: ${s.expected} students do not fit in ${roomName(p.room)} (seats ${room.capacity}).`, [i]);
    else if (s.roomType !== "any" && room.type !== s.roomType) report("H7", `${s.name} needs a ${words(s.roomType)} room, but ${roomName(p.room)} is a ${words(room.type)} room.`, [i]);
    if (periods.some((q) => blocked.has(slotKey(p.day, q)))) report("H12", `${s.name} is in a period that is blocked for everyone.`, [i]);
    else if (s.lecturer && periods.some((q) => unavailable.has(slotKey(p.day, q, s.lecturer)))) report("H8", `${s.name}: ${s.lecturerName} is not available then.`, [i]);
    if (periods.some((q) => blocked.has(slotKey(p.day, q, p.room)))) report("H12", `${s.name}: ${roomName(p.room)} is blocked at that time.`, [i]);
  });

  const seen = new Set<string>();
  for (const here of at.values()) {
    for (const i of here) {
      for (const j of here) {
        if (i >= j || seen.has(`${i}:${j}`)) continue;
        seen.add(`${i}:${j}`);
        const a = book.sessions[placements[i].session];
        const b = book.sessions[placements[j].session];
        if (placements[i].room === placements[j].room) report("H2", `${roomName(placements[i].room)} has both ${a.name} and ${b.name} at the same time.`, [i, j]);
        if (a.id === b.id) {
          report("H3", `Two weekly classes of ${a.name} overlap.`, [i, j]);
          continue;
        }
        if (a.lecturer && a.lecturer === b.lecturer) report("H1", `${a.lecturerName} teaches both ${a.name} and ${b.name} at the same time.`, [i, j]);
        const clash = book.clashes[a.id]?.[b.id];
        if (clash) {
          const who = clash.shared === 0 ? "The same students take" : clash.shared === 1 ? "1 student takes" : `${clash.shared} students take`;
          report(clash.rule, `${who} both ${a.name} and ${b.name}.`, [i, j]);
        }
      }
    }
  }

  const unplaced: { session: string; missing: number }[] = [];
  for (const s of Object.values(book.sessions)) {
    const idx = bySession.get(s.id) ?? [];
    if (idx.length > s.times) report("H10", `${s.name} is placed ${idx.length} times but needs ${s.times} a week.`, idx);
    else if (idx.length < s.times) unplaced.push({ session: s.id, missing: s.times - idx.length });
  }
  return { violations, overridden, unplaced };
}

export interface SlotOption {
  day: number;
  start: number;
  room: string;
  /** Hard rules this would break. Empty means the class fits. */
  problems: string[];
  /** Indexes into `others` of the classes it would clash with. */
  clashes: number[];
  /** Preferences it goes against, and how much they weigh together. */
  notes: string[];
  cost: number;
}

/**
 * What would happen if a class started in each period of the week, with `others` staying where they are.
 * It keeps `room` where that works, and otherwise takes the smallest free room that fits.
 */
export function slotOptions(book: RuleBook, others: RulePlacement[], session: string, room: string | null): SlotOption[] {
  const s = book.sessions[session];
  const fitting = Object.values(book.rooms)
    .filter((r) => r.active !== false && r.capacity >= s.expected && (s.roomType === "any" || r.type === s.roomType))
    .sort((a, b) => a.capacity - b.capacity);
  const fallback = room ?? fitting[0]?.id ?? Object.keys(book.rooms)[0];
  if (!fallback) return [];
  const blocked = new Set(book.blocked);
  const at = new Map<string, number[]>();
  others.forEach((p, i) => {
    for (let q = p.start; q < p.start + (book.sessions[p.session]?.length ?? 1); q++) {
      const k = slotKey(p.day, q);
      at.set(k, [...(at.get(k) ?? []), i]);
    }
  });

  return Object.entries(book.days).flatMap(([d, starts]) => {
    const day = Number(d);
    const today = others.filter((p) => p.day === day);
    return starts.map((start): SlotOption => {
      const periods = Array.from({ length: s.length }, (_, j) => start + j);
      const near = [...new Set(periods.flatMap((q) => at.get(slotKey(day, q)) ?? []))];
      const free = (r: RuleRoom) => !near.some((i) => others[i].room === r.id) && !periods.some((q) => blocked.has(slotKey(day, q, r.id)));
      const pick = (fitting.find((r) => r.id === room && free(r)) ?? fitting.find(free))?.id ?? fallback;
      const candidate = { session, day, start, room: pick };
      const broken = checkRules(book, [candidate, ...near.map((i) => others[i])]).violations.filter((v) => v.placements.includes(0));
      const clashes = [...new Set(broken.flatMap((v) => v.placements))].filter((i) => i > 0).map((i) => near[i - 1]);
      const against = broken.length > 0 ? [] : brokenPreferences(book, today, candidate);
      return {
        day, start, room: pick, clashes,
        problems: broken.map((v) => v.message),
        notes: against.map((a) => a.note),
        cost: against.reduce((sum, a) => sum + a.weight, 0),
      };
    });
  });
}

/** The preferences that depend on where one class sits. The solver also weighs P3, P4, P8 and P9. */
function brokenPreferences(book: RuleBook, today: RulePlacement[], c: RulePlacement) {
  const s = book.sessions[c.session];
  const spans = (p: RulePlacement) => Array.from({ length: book.sessions[p.session].length }, (_, j) => p.start + j);
  const periods = spans(c);
  const out: { note: string; weight: number }[] = [];
  const add = (rule: string, note: string) => {
    const weight = book.prefs[rule]?.weight ?? 0;
    if (weight > 0) out.push({ note, weight });
  };

  if (s.lecturer) {
    const mine = book.preferred.filter((k) => k.endsWith(`:${s.lecturer}`));
    if (mine.length > 0 && !periods.every((q) => mine.includes(slotKey(c.day, q, s.lecturer)))) add("P1", `Not one of ${s.lecturerName}'s preferred times.`);
    const teaching = new Set([...periods, ...today.filter((p) => book.sessions[p.session].lecturer === s.lecturer).flatMap(spans)]);
    let from = periods[0];
    let to = periods[periods.length - 1];
    while (teaching.has(from - 1)) from--;
    while (teaching.has(to + 1)) to++;
    const limit = book.prefs.P6?.limit || 3;
    if (to - from + 1 > limit) add("P6", `${s.lecturerName} would teach ${to - from + 1} periods in a row.`);
  }
  const sameCourse = today.find(
    (p) => p.session === c.session || (book.clashes[c.session]?.[p.session] && book.sessions[p.session].courses.some((x) => s.courses.includes(x)))
  );
  if (sameCourse) add("P2", `${book.sessions[sameCourse.session].name} is already on this day.`);
  const cohortLimit = book.prefs.P5?.limit || 6;
  const longest = Math.max(
    0,
    ...book.cohorts[c.session].map(
      (co) => new Set([...periods, ...today.filter((p) => book.cohorts[p.session].includes(co)).flatMap(spans)]).size
    )
  );
  if (longest > cohortLimit) add("P5", `Its students would have ${longest} periods that day.`);
  const day = book.days[c.day];
  if (periods[0] === day[0] || periods[periods.length - 1] === day[day.length - 1]) add("P7", "Uses the first or last period of the day.");
  return out;
}

/** fatal: nothing can be generated. warnings: these classes will be left out or are tight. */
export function precheck(book: RuleBook) {
  const fatal: string[] = [];
  const warnings: string[] = [];
  const sessions = Object.values(book.sessions);
  const rooms = Object.values(book.rooms).filter((r) => r.active !== false);
  const slots = Object.entries(book.days).flatMap(([d, ps]) => ps.map((p) => [Number(d), p] as const));
  if (slots.length === 0) fatal.push("There is no time grid for this semester. Import periods.csv from Master Data first.");
  if (sessions.length === 0) fatal.push("There are no classes to place. Import sessions.csv from Master Data first.");
  if (rooms.length === 0) fatal.push("There are no active rooms.");

  const load = new Map<string, { name: string; periods: number }>();
  for (const s of sessions) {
    if (s.lecturer) {
      const l = load.get(s.lecturer) ?? { name: s.lecturerName ?? s.lecturer, periods: 0 };
      load.set(s.lecturer, { ...l, periods: l.periods + s.length * s.times });
    } else warnings.push(`${s.name} has no lecturer yet.`);
    const right = rooms.filter((r) => s.roomType === "any" || r.type === s.roomType);
    const kind = s.roomType === "any" ? "" : `${words(s.roomType)} `;
    const biggest = Math.max(0, ...right.map((r) => r.capacity));
    if (right.length === 0) warnings.push(`${s.name}: there is no active ${kind}room.`);
    else if (s.expected > biggest) warnings.push(`${s.name}: ${s.expected} students, but the largest ${kind}room seats ${biggest}.`);
    if (slots.length > 0 && !slots.some(([d, p]) => fits(book, d, p, s.length))) warnings.push(`${s.name} needs ${s.length} periods in a row, longer than any stretch in the grid.`);
  }
  const unavailable = new Set(book.unavailable);
  for (const [who, l] of load) {
    const free = slots.filter(([d, p]) => !unavailable.has(slotKey(d, p, who))).length;
    if (slots.length > 0 && l.periods > free) warnings.push(`${l.name} teaches ${l.periods} periods a week but is only available for ${free}.`);
  }
  return { fatal, warnings };
}

/** Names from the requirements document, in the order Settings shows them. */
export const RULE_INFO: Record<string, { name: string; about: string }> = {
  H1: { name: "Lecturer clash", about: "A lecturer teaches one class at a time." },
  H2: { name: "Room clash", about: "A room holds one class at a time." },
  H3: { name: "Student clash", about: "A cohort never has two core classes, or a core class and its elective, at once." },
  H4: { name: "Elective overlap", about: "Two electives overlap only if no student takes both." },
  H5: { name: "Groups", about: "Different groups of the same course may run at the same time." },
  H6: { name: "Room capacity", about: "The room seats everyone expected." },
  H7: { name: "Room type", about: "Practicals go in labs, lectures in lecture rooms." },
  H8: { name: "Lecturer availability", about: "Classes are only placed when the lecturer is available." },
  H9: { name: "Full length", about: "A class fills periods in a row on one day." },
  H10: { name: "Classes per week", about: "Each class runs the required number of times a week." },
  H11: { name: "Locked classes", about: "Locked classes stay where they are when you generate again." },
  H12: { name: "Blocked times and rooms", about: "Blocked periods and rooms stay empty." },
  P1: { name: "Preferred periods", about: "Use the periods lecturers prefer." },
  P2: { name: "Spread across the week", about: "Put a course's classes on different days." },
  P3: { name: "Theory before practical", about: "Hold a course's theory before its practical in the week." },
  P4: { name: "Few long gaps", about: "Avoid gaps of two or more free periods in a cohort's day." },
  P5: { name: "Cohort's daily limit", about: "Avoid giving a cohort more than its daily limit of periods." },
  P6: { name: "Lecturer's breaks", about: "Avoid too many teaching periods in a row." },
  P7: { name: "Early and late periods", about: "Use the first and last period of the day sparingly." },
  P8: { name: "Right-sized rooms", about: "Avoid putting small classes in large rooms." },
  P9: { name: "Keep published times", about: "Move as few classes as possible from the published timetable." },
};
