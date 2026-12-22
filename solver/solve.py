"""Wakati timetable solver (OR-Tools CP-SAT). Hard rules come from rules.py.

Two passes: first place as many classes as possible, starting from a quick greedy timetable, then
improve the preferences P1-P9 without giving up any placed class. Locked classes are fixed and
everything else is planned around them. Identical rooms are planned as one group and told apart at
the end, which keeps the model small enough for a whole university.

By hand: python solver/solve.py imports/templates [--time-limit 60] [--out placements.json]
Exit 0 = everything placed, 2 = some classes left out (with reasons), 1 = nothing could be generated.
"""
import argparse, json, sys, time
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rules  # noqa: E402
from ortools.sat.python import cp_model  # noqa: E402

DEFAULT_PREFS = {
    "P1": {"weight": 10}, "P2": {"weight": 8}, "P3": {"weight": 6}, "P4": {"weight": 5}, "P5": {"weight": 5, "limit": 6},
    "P6": {"weight": 5, "limit": 3}, "P7": {"weight": 3}, "P8": {"weight": 2}, "P9": {"weight": 7}}
SCALE = 10  # one broken preference costs weight * SCALE, so partial costs stay whole numbers


def cliques(nodes, clash):
    """Cover every clashing pair with groups in which everyone clashes; one constraint per group beats one per pair."""
    near = {a: {b for b in nodes if b != a and clash(a, b)} for a in nodes}
    left = {(a, b) for a in nodes for b in near[a] if a < b}
    out = []
    while left:
        a, b = min(left)
        group, pool = {a, b}, near[a] & near[b]
        while pool:
            c = max(sorted(pool), key=lambda n: len(near[n] & pool))
            group.add(c)
            pool &= near[c]
        left -= {(x, y) for x in group for y in group}
        out.append(sorted(group))
    return out


def solve(problem, time_limit=60, prefs=None, locked=(), previous=()):
    """Returns {status, score, placed, unplaced} or {fatal: [...]}.
    locked / previous: [{session, day, start, room}] to keep / to stay close to (P9)."""
    started = time.monotonic()
    fatal = rules.precheck(problem)["fatal"]
    if fatal:
        return {"fatal": fatal}
    prefs = {r: p for r, p in (prefs or {}).items() if p.get("weight", 0) > 0}
    sessions = problem.sessions

    # A lock whose slot has left the grid cannot be honoured; the class is planned again.
    fixed, dropped = [], []
    for p in locked:
        ok = p["session"] in sessions and problem.cover(p["session"], p["day"], p["start"])
        (fixed if ok else dropped).append({**p, "locked": True})
    fixed_at = defaultdict(list)
    for p in fixed:
        for slot in problem.cover(p["session"], p["day"], p["start"]):
            fixed_at[slot].append(p)
    have = Counter(p["session"] for p in fixed)
    todo = {k: s["times"] - have[k] for k, s in sessions.items() if s["times"] > have[k]}
    clash = {}
    for a in todo:
        for b in sessions:
            clash[a, b] = problem.student_clash(a, b) or (sessions[a]["lecturer"] and sessions[a]["lecturer"] == sessions[b]["lecturer"])

    # Rooms are interchangeable when they match in type and size and nothing is blocked or locked in them.
    special = {b[2] for b in problem.blocked} | {p["room"] for p in fixed}
    groups = defaultdict(list)
    for r, room in problem.rooms.items():
        groups[r if r in special else (room["type"], room["capacity"], room.get("active") is not False)].append(r)

    m = cp_model.CpModel()
    x, y = defaultdict(dict), defaultdict(dict)  # x[k][day, start][room group], y[k][day, start]
    covers, in_room = defaultdict(list), defaultdict(list)
    for k in todo:
        ok_groups = [g for g, rs in groups.items() if not problem.room_problem(k, rs[0])]
        for day, periods in problem.days.items():
            for start in periods:
                cover = problem.cover(k, day, start)
                if not cover or problem.time_problem(k, cover) or any(clash[k, p["session"]] for c in cover for p in fixed_at[c]):
                    continue
                free = [g for g in ok_groups if not any((*c, g) in problem.blocked or any(p["room"] == g for p in fixed_at[c]) for c in cover)]
                if not free:
                    continue
                x[k][day, start] = {g: m.new_bool_var("") for g in free}
                y[k][day, start] = m.new_bool_var("")
                m.add(sum(x[k][day, start].values()) == y[k][day, start])
                for c in cover:
                    covers[k, c].append(y[k][day, start])
                    for g, v in x[k][day, start].items():
                        in_room[c, g].append(v)
    slots = [(d, p) for d, ps in problem.days.items() for p in ps]
    missing = {k: m.new_int_var(0, n, "") for k, n in todo.items()}
    for k, n in todo.items():
        m.add(sum(y[k].values()) + missing[k] == n)
        if n > 1:
            for c in slots:
                m.add_at_most_one(covers[k, c])
    for (_, g), vs in in_room.items():
        if len(vs) > len(groups[g]):
            m.add(sum(vs) <= len(groups[g]))
    for group in cliques(sorted(todo), lambda a, b: clash[a, b]):
        for c in slots:
            m.add_at_most_one(v for k in group for v in covers[k, c])

    def run(seconds, fix=False):
        s = cp_model.CpSolver()
        s.parameters.max_time_in_seconds = max(seconds, 1)
        s.parameters.num_search_workers = 8
        s.parameters.random_seed = 1
        s.parameters.fix_variables_to_their_hinted_value = fix
        return s, s.solve(m)
    def left(): return time_limit - (time.monotonic() - started)
    def pick(s): return {k: {at: g for at, by_group in x[k].items() for g, v in by_group.items() if s.value(v)} for k in todo}
    def short(): return sum(todo[k] - len(chosen[k]) for k in todo)
    def hint():
        m.clear_hints()
        for k in todo:
            m.add_hint(missing[k], todo[k] - len(chosen[k]))
            for at, by_group in x[k].items():
                m.add_hint(y[k][at], at in chosen[k])
                for g, v in by_group.items():
                    m.add_hint(v, chosen[k].get(at) == g)

    solved = (cp_model.OPTIMAL, cp_model.FEASIBLE)
    chosen = greedy(problem, todo, x, clash, groups)
    best = True
    if short():
        hint()
        m.minimize(sum(missing.values()))
        solver, status = run(left() * 0.5 if prefs else left())
        best = status == cp_model.OPTIMAL
        if status in solved:  # otherwise time ran out and the greedy timetable still stands
            chosen = pick(solver)
    cost = preference_costs(m, problem, prefs, todo, x, y, covers, fixed, previous, groups)
    if cost:
        m.add(sum(missing.values()) <= short())
        m.minimize(sum(cost))
        hint()
        # Work out what this timetable costs, so the second pass starts from it instead of from nothing.
        full, status = run(min(10, left()), fix=True)
        if status in solved:
            m.clear_hints()
            for i in range(len(m.proto.variables)):
                var = m.get_int_var_from_proto_index(i)
                m.add_hint(var, full.value(var))
        solver, status = run(left())
        best = best and status == cp_model.OPTIMAL
        if status in solved:
            chosen = pick(solver)

    lost = {k: todo[k] - len(chosen[k]) for k in todo}
    placed = fixed + name_rooms(problem, chosen, groups, previous)
    placed.sort(key=lambda p: (p["day"], p["start"], p["session"], p["room"]))
    unplaced = [{"session": k, "missing": n, "reason": explain(problem, k, placed)} for k, n in lost.items() if n]
    needed = sum(s["times"] for s in sessions.values())
    out = {"status": "OPTIMAL" if best else "FEASIBLE", "score": round(100 * (needed - sum(lost.values())) / needed, 1),
           "placed": placed, "unplaced": unplaced}
    if dropped:
        out["notes"] = "Locks no longer in the time grid were ignored: " + ", ".join(sorted({p["session"] for p in dropped}))
    return out


def greedy(problem, todo, x, clash, groups):
    """First-fit timetable, hardest classes first. {session: {(day, start): room group}}"""
    chosen, at, used = {k: {} for k in todo}, defaultdict(set), Counter()
    for k in sorted(todo, key=lambda k: (sum(len(g) for g in x[k].values()), k)):
        days = Counter()
        for day, start in sorted(x[k]):
            if len(chosen[k]) == todo[k]:
                break
            cover = problem.cover(k, day, start)
            if days[day] and todo[k] <= len(problem.days) or any(clash[k, o] for c in cover for o in at[c]):
                continue
            fits = [g for g in x[k][day, start] if all(used[c, g] < len(groups[g]) for c in cover)]
            if not fits:
                continue
            g = min(fits, key=lambda g: problem.rooms[groups[g][0]]["capacity"])
            chosen[k][day, start] = g
            days[day] += 1
            for c in cover:
                at[c].add(k)
                used[c, g] += 1
    return chosen


def name_rooms(problem, chosen, groups, previous):
    """Give each class a real room from its group. Going in start order, a group never runs out: the
    model already limits how many of its rooms are busy at once."""
    was = {(p["session"], p["day"], p["start"]): p["room"] for p in previous}
    placed, busy = [], set()
    todo = sorted(((d, s, k, g) for k, at in chosen.items() for (d, s), g in at.items()), key=lambda t: (t[0], t[1], was.get((t[2], t[0], t[1])) is None, t[2]))
    for day, start, k, g in todo:
        cover = problem.cover(k, day, start)
        free = [r for r in groups[g] if not any((c, r) in busy for c in cover)]
        old = was.get((k, day, start))
        room = old if old in free else free[0]
        busy |= {(c, room) for c in cover}
        placed.append({"session": k, "day": day, "start": start, "room": room, "locked": False, "override": None})
    return placed


def preference_costs(m, problem, prefs, todo, x, y, covers, fixed, previous, groups):
    cost, sessions = [], problem.sessions
    fixed_cover = defaultdict(int)
    for p in fixed:
        for c in problem.cover(p["session"], p["day"], p["start"]):
            fixed_cover[p["session"], c] += 1

    def on(k, c): return sum(covers[k, c]) + fixed_cover[k, c] if (k, c) in covers or (k, c) in fixed_cover else 0
    def over(expr, limit, top):
        v = m.new_int_var(0, top, "")
        m.add(v >= expr - limit)
        return v
    def weight(rule): return prefs[rule]["weight"] * SCALE

    was = {(p["session"], p["day"], p["start"]): p["room"] for p in previous}
    biggest = max(r["capacity"] for r in problem.rooms.values())
    for k in todo:
        s = sessions[k]
        for (day, start), v in y[k].items():
            c = 0
            if "P1" in prefs and s["lecturer"]:
                liked = sum((s["lecturer"], *slot) in problem.preferred for slot in problem.cover(k, day, start))
                c -= weight("P1") * liked // s["length"]
            if "P7" in prefs and (start == problem.days[day][0] or start + s["length"] - 1 == problem.days[day][-1]):
                c += weight("P7")
            if "P9" in prefs and (k, day, start) in was:
                c -= weight("P9") * 2 // 3
                for g, xv in x[k][day, start].items():
                    if was[k, day, start] in groups[g]:
                        cost.append(-weight("P9") // 3 * xv)
            if c:
                cost.append(c * v)
            if "P8" in prefs:
                for g, xv in x[k][day, start].items():
                    waste = weight("P8") * (problem.rooms[groups[g][0]]["capacity"] - s["expected"]) // biggest
                    if waste:
                        cost.append(waste * xv)

    if "P2" in prefs or "P3" in prefs:
        by_course = defaultdict(set)
        for k, s in sessions.items():
            for course in s["courses"]:
                by_course[course].add(k)
        families = {tuple(sorted({b for b in ks if problem.student_clash(a, b)})) for ks in by_course.values() for a in ks}
        starts = defaultdict(list)
        for k in todo:
            for at, v in y[k].items():
                starts[k].append((at, v))
        for p in fixed:
            starts[p["session"]].append(((p["day"], p["start"]), 1))
        if "P2" in prefs:
            for ks in sorted(families):
                n = sum(sessions[k]["times"] for k in ks)
                for day in problem.days if n > 1 else ():
                    cost.append(weight("P2") * over(sum(v for k in ks for (d, _), v in starts[k] if d == day), 1, n))
        if "P3" in prefs:
            pairs = {(t, p) for ks in families for t in ks for p in ks
                     if sessions[t]["component"] == "theory" and sessions[p]["component"] == "practical" and sessions[t]["times"] == sessions[p]["times"] == 1}
            for t, p in sorted(pairs):
                late = m.new_bool_var("")
                when = lambda k: sum((d * 100 + q) * v for (d, q), v in starts[k])  # noqa: E731
                m.add(when(t) <= when(p) + 1000 * late)
                cost.append(weight("P3") * late)

    if "P4" in prefs or "P5" in prefs:
        by_cohort = defaultdict(list)
        for k in sessions:
            for c in problem.cohorts[k]:
                by_cohort[c].append(k)
        for _, ks in sorted(by_cohort.items()):
            for day, periods in problem.days.items():
                busy = []
                for p in periods:
                    here = [on(k, (day, p)) for k in ks]
                    b = m.new_bool_var("")
                    for h in here:
                        if not isinstance(h, int) or h:
                            m.add(b >= h)
                    m.add(b <= sum(here))
                    busy.append(b)
                if "P5" in prefs:
                    limit = prefs["P5"].get("limit") or 6
                    if len(periods) > limit:
                        cost.append(weight("P5") * over(sum(busy), limit, len(periods)))
                if "P4" in prefs and len(periods) > 3:
                    before, after, idle = {}, {}, {}
                    n = len(periods)
                    for i in range(n):
                        before[i], after[i], idle[i] = (m.new_bool_var("") for _ in range(3))
                    for i in range(1, n):
                        m.add(before[i] >= before[i - 1]); m.add(before[i] >= busy[i - 1])
                        m.add(after[i - 1] >= after[i]); m.add(after[i - 1] >= busy[i])
                    for i in range(n):
                        m.add(idle[i] >= before[i] + after[i] - busy[i] - 1)
                    for i in range(n - 1):  # one free period is a break; two in a row is a gap
                        cost.append(weight("P4") * over(idle[i] + idle[i + 1], 1, 1))

    if "P6" in prefs:
        limit = prefs["P6"].get("limit") or 3
        by_lecturer = defaultdict(list)
        for k, s in sessions.items():
            if s["lecturer"]:
                by_lecturer[s["lecturer"]].append(k)
        for _, ks in sorted(by_lecturer.items()):
            for day, periods in problem.days.items():
                for i in range(len(periods) - limit):
                    window = periods[i:i + limit + 1]
                    if window[-1] - window[0] == limit:
                        cost.append(weight("P6") * over(sum(on(k, (day, p)) for k in ks for p in window), limit, len(ks) * (limit + 1)))
    return cost


def explain(problem, k, placed):
    """Why a class was left out: what stands in the way at each time it could have started."""
    s = problem.sessions[k]
    short = rules.room_shortage(problem, k)
    if short:
        return short[0].upper() + short[1:]
    at = defaultdict(list)
    for p in placed:
        for c in problem.cover(p["session"], p["day"], p["start"]) or ():
            at[c].append(p)
    why, total = Counter(), 0
    lecturer = s["lecturerName"] or s["lecturer"]
    for day, periods in problem.days.items():
        for start in periods:
            cover = problem.cover(k, day, start)
            if not cover:
                continue
            total += 1
            bad = problem.time_problem(k, cover)
            others = [p for c in cover for p in at[c]]
            if bad:
                why["the period is blocked" if bad[0] == "H12" else f"{lecturer} is unavailable"] += 1
            elif s["lecturer"] and any(problem.sessions[p["session"]]["lecturer"] == s["lecturer"] for p in others):
                why[f"{lecturer} is teaching another class"] += 1
            elif any(problem.student_clash(k, p["session"]) for p in others):
                why["its students have another class"] += 1
            else:
                why["no suitable room is free"] += 1
    if not total:
        return f"It needs {s['length']} periods in a row, longer than any stretch in the time grid."
    parts = "; ".join(f"{reason} ({n})" for reason, n in why.most_common())
    return f"None of its {total} possible start times worked: {parts}."


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dir")
    ap.add_argument("--time-limit", type=int, default=60)
    ap.add_argument("--out", default="placements.json")
    a = ap.parse_args()
    out = solve(rules.from_csv(a.dir), a.time_limit, DEFAULT_PREFS)
    if "fatal" in out:
        print(json.dumps(out, indent=2)); return 1
    Path(a.out).write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in out.items() if k != "placed"}, indent=2))
    print(f"placed {len(out['placed'])} classes -> {a.out}")
    return 2 if out["unplaced"] else 0


if __name__ == "__main__":
    sys.exit(main())
