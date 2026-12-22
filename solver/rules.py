"""The hard rules H1-H12, in one place for the solver, the checker and the pre-check.

web/src/lib/rules.ts is the same thing for the editor and the publish check. Both are tested against
solver/tests/cases.json: change a rule in one, add a case, and the other fails until it matches.

Who has to be in a class (H3, H4, H5):
  - Core classes are attended by every cohort that takes any of their course codes.
  - Electives are attended by the students who chose them. They clash with those students' core classes
    and with any elective that shares a student; other electives may run in parallel.
  - Different groups of the same course may run in parallel. Groups of different courses may not,
    because nothing guarantees that "Group A" is the same people in both.
"""
import csv
from collections import defaultdict
from pathlib import Path

FIELDS = ("grid", "rooms", "sessions", "electives", "cohorts", "students", "unavailable", "preferred", "blocked")
SESSION_DEFAULTS = {"courses": [], "length": 2, "times": 1, "roomType": "lecture", "expected": 0,
                    "lecturer": None, "lecturerName": None, "group": None, "component": "theory"}


def words(s):
    return str(s).replace("_", " ")


class Problem:
    def __init__(self, data):
        self.days = defaultdict(list)
        for d, p in data.get("grid", []):
            self.days[d].append(p)
        self.days = {d: sorted(set(ps)) for d, ps in sorted(self.days.items())}
        self.rooms = {r["id"]: r for r in data.get("rooms", [])}
        self.sessions = {s["id"]: {**SESSION_DEFAULTS, **s} for s in data.get("sessions", [])}
        self.unavailable = {tuple(x) for x in data.get("unavailable", [])}
        self.preferred = {tuple(x) for x in data.get("preferred", [])}
        self.blocked = {tuple(x) for x in data.get("blocked", [])}
        electives, cohorts = set(data.get("electives", [])), data.get("cohorts", {})

        choosers, chooser_cohorts = defaultdict(set), defaultdict(set)
        for i, st in enumerate(data.get("students", [])):
            for c in st["courses"]:
                if c in electives:
                    choosers[c].add(i)
                    if st.get("cohort"):
                        chooser_cohorts[c].add(st["cohort"])
        self.elective, self.cohorts, self.choosers = {}, {}, {}
        for k, s in self.sessions.items():
            cs = s["courses"]
            self.elective[k] = bool(cs) and all(c in electives for c in cs)
            self.cohorts[k] = {x for c in cs for x in cohorts.get(c, [])} | {x for c in cs for x in chooser_cohorts[c]}
            self.choosers[k] = {x for c in cs for x in choosers[c]}

    def name(self, k):
        return self.sessions[k].get("name") or k

    def room_name(self, r):
        return self.rooms[r].get("name") or r if r in self.rooms else "an unknown room"

    def cover(self, k, day, start):
        """The periods a class fills, or None when they are not consecutive periods of one day (H9)."""
        want = range(start, start + self.sessions[k]["length"])
        return [(day, p) for p in want] if all(p in self.days.get(day, ()) for p in want) else None

    def student_clash(self, a, b):
        """'H3' or 'H4' when some student has to attend both, else None."""
        if a == b:
            return "H3"
        sa, sb = self.sessions[a], self.sessions[b]
        both_elective = self.elective[a] and self.elective[b]
        rule = "H4" if both_elective else "H3"
        if set(sa["courses"]) & set(sb["courses"]):
            ga, gb = ((s["group"] or "").strip().lower() for s in (sa, sb))
            return None if ga and gb and ga != gb else rule
        if self.choosers[a] & self.choosers[b]:
            return rule
        return "H3" if not both_elective and self.cohorts[a] & self.cohorts[b] else None

    def room_problem(self, k, r):
        s, room = self.sessions[k], self.rooms.get(r)
        if room is None or room.get("active") is False:
            return "H12", f"{self.name(k)}: {self.room_name(r)} is not in use."
        if room["capacity"] < s["expected"]:
            return "H6", f"{self.name(k)}: {s['expected']} students do not fit in {self.room_name(r)} (seats {room['capacity']})."
        if s["roomType"] != "any" and room["type"] != s["roomType"]:
            return "H7", f"{self.name(k)} needs a {words(s['roomType'])} room, but {self.room_name(r)} is a {words(room['type'])} room."
        return None

    def time_problem(self, k, cover):
        s = self.sessions[k]
        if any((d, p, None) in self.blocked for d, p in cover):
            return "H12", f"{self.name(k)} is in a period that is blocked for everyone."
        if s["lecturer"] and any((s["lecturer"], d, p) in self.unavailable for d, p in cover):
            return "H8", f"{self.name(k)}: {s['lecturerName'] or s['lecturer']} is not available then."
        return None


def check(problem, placements):
    """placements: [{session, day, start, room, override?}]. Returns violations, overridden and unplaced."""
    violations, overridden, counts, fills = [], [], defaultdict(int), []

    def report(rule, message, idx):
        v = {"rule": rule, "message": message, "placements": list(idx), "sessions": sorted({placements[i]["session"] for i in idx})}
        # Every class in a clash needs a reason, so an old reason cannot excuse a class that moves in later.
        (overridden if all(placements[i].get("override") for i in idx) else violations).append(v)

    for i, p in enumerate(placements):
        k, day, start, room = p["session"], p["day"], p["start"], p["room"]
        counts[k] += 1
        s = problem.sessions[k]
        cover = problem.cover(k, day, start)
        fills.append({(day, start + j) for j in range(s["length"])})
        if cover is None:
            report("H9", f"{problem.name(k)} needs {s['length']} periods in a row and does not fit there.", [i])
        found = [problem.room_problem(k, room), problem.time_problem(k, fills[i])]
        if any((d, q, room) in problem.blocked for d, q in fills[i]):
            found.append(("H12", f"{problem.name(k)}: {problem.room_name(room)} is blocked at that time."))
        for f in filter(None, found):
            report(*f, [i])

    at = defaultdict(list)
    for i, f in enumerate(fills):
        for slot in f:
            at[slot].append(i)
    for i, j in sorted({(a, b) for lst in at.values() for a in lst for b in lst if a < b}):
        a, b = placements[i]["session"], placements[j]["session"]
        na, nb, lec = problem.name(a), problem.name(b), problem.sessions[a]["lecturer"]
        if placements[i]["room"] == placements[j]["room"]:
            report("H2", f"{problem.room_name(placements[i]['room'])} has both {na} and {nb} at the same time.", [i, j])
        if a == b:
            report("H3", f"Two weekly classes of {na} overlap.", [i, j])
            continue
        if lec and lec == problem.sessions[b]["lecturer"]:
            report("H1", f"{problem.sessions[a]['lecturerName'] or lec} teaches both {na} and {nb} at the same time.", [i, j])
        rule = problem.student_clash(a, b)
        if rule:
            shared = len(problem.choosers[a] & problem.choosers[b])
            who = f"{shared} student{'' if shared == 1 else 's'} take" + ("s" if shared == 1 else "") if shared else "The same students take"
            report(rule, f"{who} both {na} and {nb}.", [i, j])

    unplaced = []
    for k, s in problem.sessions.items():
        if counts[k] > s["times"]:
            idx = [i for i, p in enumerate(placements) if p["session"] == k]
            report("H10", f"{problem.name(k)} is placed {counts[k]} times but needs {s['times']} a week.", idx)
        elif counts[k] < s["times"]:
            unplaced.append({"session": k, "missing": s["times"] - counts[k]})
    return {"violations": violations, "overridden": overridden, "unplaced": unplaced}


def precheck(problem):
    """fatal: nothing can be generated. warnings: these classes will be left out or are tight."""
    fatal, warnings = [], []
    if not problem.days:
        fatal.append("There is no time grid for this semester. Import periods.csv first.")
    if not problem.sessions:
        fatal.append("There are no classes to place. Import sessions.csv first.")
    if not any(r.get("active") is not False for r in problem.rooms.values()):
        fatal.append("There are no active rooms.")
    load = defaultdict(int)
    for k, s in problem.sessions.items():
        if s["lecturer"]:
            load[s["lecturer"]] += s["length"] * s["times"]
        else:
            warnings.append(f"{problem.name(k)} has no lecturer yet.")
        why = room_shortage(problem, k)
        if why:
            warnings.append(f"{problem.name(k)}: {why}")
        if problem.days and not any(problem.cover(k, d, p) for d, ps in problem.days.items() for p in ps):
            warnings.append(f"{problem.name(k)} needs {s['length']} periods in a row, longer than any stretch in the grid.")
    grid = {(d, p) for d, ps in problem.days.items() for p in ps}
    for lec, periods in load.items():
        free = sum((lec, d, p) not in problem.unavailable for d, p in grid)
        if grid and periods > free:
            name = next(s["lecturerName"] or lec for s in problem.sessions.values() if s["lecturer"] == lec)
            warnings.append(f"{name} teaches {periods} periods a week but is only available for {free}.")
    return {"ok": not fatal, "fatal": fatal, "warnings": warnings}


def room_shortage(problem, k):
    s = problem.sessions[k]
    right = [r for r in problem.rooms.values() if r.get("active") is not False and s["roomType"] in ("any", r["type"])]
    kind = "" if s["roomType"] == "any" else words(s["roomType"]) + " "
    if not right:
        return f"there is no active {kind}room."
    big = max(r["capacity"] for r in right)
    return f"{s['expected']} students, but the largest {kind}room seats {big}." if s["expected"] > big else None


def read_csv(folder, name):
    path = Path(folder) / name
    if not path.exists():
        return []
    with open(path, newline="", encoding="utf-8-sig") as fh:
        return [{k: (v or "").strip() for k, v in r.items() if k} for r in csv.DictReader(fh)]


def yes(v):
    return str(v).lower() in ("true", "1", "yes")


def from_csv(folder):
    """The import templates, for running the solver or checker by hand."""
    def cohort(r): return f"{r['programme_code']}-{r['level']}"
    def slot(r): return int(r["day_of_week"]), int(r["period_index"])
    courses, cohorts, choices = defaultdict(list), defaultdict(list), defaultdict(list)
    for r in read_csv(folder, "session_courses.csv"): courses[r["session_key"]].append(r["course_code"])
    for r in read_csv(folder, "cohort_courses.csv"): cohorts[r["course_code"]].append(cohort(r))
    for r in read_csv(folder, "elective_choices.csv"): choices[r["student_index"]].append(r["course_code"])
    who = {r["index_number"]: cohort(r) for r in read_csv(folder, "students.csv")}
    avail = read_csv(folder, "lecturer_availability.csv")
    return Problem({
        "grid": [slot(r) for r in read_csv(folder, "periods.csv")],
        "rooms": [{"id": r["code"], "capacity": int(r["capacity"]), "type": r["type"], "active": yes(r.get("active") or "true")} for r in read_csv(folder, "rooms.csv")],
        "sessions": [{"id": r["session_key"], "courses": courses[r["session_key"]], "length": int(r["length_periods"] or 1), "times": int(r["times_per_week"] or 1),
                      "roomType": r["required_room_type"] or "lecture", "expected": int(r["expected_students"] or 0), "lecturer": r["lecturer_email"].lower() or None,
                      "group": r["group_label"] or None, "component": r["component"] or "theory"} for r in read_csv(folder, "sessions.csv")],
        "electives": [r["code"] for r in read_csv(folder, "courses.csv") if yes(r["is_elective"])],
        "cohorts": cohorts,
        "students": [{"cohort": who.get(i), "courses": cs} for i, cs in choices.items()],
        "unavailable": [(r["lecturer_email"].lower(), *slot(r)) for r in avail if r["status"] == "unavailable"],
        "preferred": [(r["lecturer_email"].lower(), *slot(r)) for r in avail if r["status"] == "preferred"],
        "blocked": [(*slot(r), r["room_code"] or None) for r in read_csv(folder, "blocked_slots.csv")],
    })
