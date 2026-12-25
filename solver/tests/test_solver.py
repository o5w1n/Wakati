"""Run: wenv/Scripts/python.exe -m unittest discover -s solver/tests   (stdlib only, needs ortools)"""
import json, sys, tempfile, unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import rules, solve, worker  # noqa: E402

CASES = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))


def problem(**over):
    return rules.Problem({**CASES["base"], **over})


def pairs(violations):
    return sorted([v["rule"], sorted(v["sessions"])] for v in violations)


class SharedCases(unittest.TestCase):
    def test_cases(self):
        for case in CASES["cases"]:
            with self.subTest(case["name"]):
                p = rules.Problem({**CASES["base"], **{k: v for k, v in case.items() if k in rules.FIELDS}})
                got = rules.check(p, case["placements"])
                self.assertEqual(pairs(got["violations"]), sorted([r, sorted(s)] for r, s in case["expect"]))
                self.assertEqual(pairs(got["overridden"]), sorted([r, sorted(s)] for r, s in case.get("overridden", [])))
                if "unplaced" in case:
                    self.assertEqual({u["session"]: u["missing"] for u in got["unplaced"]}, case["unplaced"])


class Solving(unittest.TestCase):
    def solve(self, p, **kw):
        out = solve.solve(p, time_limit=kw.pop("time_limit", 5), **kw)
        bad = [v for v in rules.check(p, out["placed"])["violations"] if not kw.get("locked")]
        self.assertEqual(bad, [], "solver output breaks a rule")
        return out

    def slots(self, out, sid):
        return sorted((r["day"], r["start"]) for r in out["placed"] if r["session"] == sid)

    def test_one_impossible_class_does_not_sink_the_rest(self):
        # 'big' fits nowhere and needs two classes a week; this used to make the whole run fail.
        p = problem(sessions=[{"id": "big", "courses": ["C1"], "expected": 500, "times": 2}, {"id": "ok", "courses": ["C2"]}])
        out = self.solve(p)
        self.assertEqual(len(self.slots(out, "ok")), 1)
        self.assertEqual([(u["session"], u["missing"]) for u in out["unplaced"]], [("big", 2)])
        self.assertIn("500", out["unplaced"][0]["reason"])

    def test_places_as_many_weekly_classes_as_fit(self):
        p = problem(grid=[[1, 1], [1, 2]], sessions=[{"id": "a", "courses": ["C1"], "times": 3}])
        out = self.solve(p)
        self.assertEqual(len(out["placed"]), 1)
        self.assertEqual(out["unplaced"][0]["missing"], 2)
        self.assertEqual(out["score"], 33.3)

    def test_score_never_passes_100(self):
        out = self.solve(problem(sessions=[{"id": "a", "courses": ["C1"], "times": 2}]))
        self.assertEqual(out["score"], 100)

    def test_groups_share_the_only_slot(self):
        p = problem(grid=[[1, 1], [1, 2]], sessions=[{"id": "a", "courses": ["C1"], "group": "A"}, {"id": "b", "courses": ["C1"], "group": "B"}])
        self.assertEqual(self.solve(p)["unplaced"], [])

    def test_inactive_room_unused(self):
        p = problem(rooms=[{"id": "OFF", "capacity": 100, "type": "lecture", "active": False}, {"id": "tiny", "capacity": 5, "type": "lecture"}],
                    sessions=[{"id": "a", "courses": ["C1"], "expected": 30}])
        self.assertEqual(self.solve(p)["placed"], [])

    def test_locked_class_stays_and_others_work_around_it(self):
        locked = [{"session": "a", "day": 2, "start": 3, "room": "R2", "override": None}]
        p = problem(sessions=[{"id": "a", "courses": ["C1"]}, {"id": "b", "courses": ["C2"]}])
        out = self.solve(p, locked=locked)
        self.assertEqual(self.slots(out, "a"), [(2, 3)])
        self.assertTrue(next(r for r in out["placed"] if r["session"] == "a")["locked"])
        self.assertEqual(rules.check(p, out["placed"])["violations"], [])

    def test_locked_classes_that_clash_are_kept_not_fatal(self):
        locked = [{"session": s, "day": 1, "start": 1, "room": "R1", "override": "agreed"} for s in ("a", "b")]
        p = problem(sessions=[{"id": s, "courses": [c]} for s, c in (("a", "C1"), ("b", "C2"), ("c", "C3"))])
        out = self.solve(p, locked=locked)
        self.assertEqual(out["unplaced"], [])
        self.assertEqual(self.slots(out, "a"), self.slots(out, "b"))

    def test_no_grid_or_sessions_is_an_error(self):
        self.assertTrue(solve.solve(problem(grid=[], sessions=[{"id": "a", "courses": ["C1"]}]), time_limit=2)["fatal"])
        self.assertTrue(solve.solve(problem(sessions=[]), time_limit=2)["fatal"])

    # preferences, one at a time so nothing else explains the result
    def prefer(self, rule, weight=10, limit=None):
        return {rule: {"weight": weight, "limit": limit}}

    def test_p1_only_the_preferred_periods_count(self):
        p = problem(sessions=[{"id": "a", "courses": ["C1"], "lecturer": "x"}], preferred=[["x", 1, 3], ["x", 1, 4]])
        self.assertEqual(self.slots(self.solve(p, prefs=self.prefer("P1")), "a"), [(1, 3)])

    def test_p2_spreads_weekly_classes(self):
        out = self.solve(problem(sessions=[{"id": "a", "courses": ["C1"], "times": 2}]), prefs=self.prefer("P2"))
        self.assertEqual({d for d, _ in self.slots(out, "a")}, {1, 2})

    def test_p3_theory_first(self):
        p = problem(grid=[[1, 1], [1, 2], [2, 1], [2, 2]], sessions=[
            {"id": "lab", "courses": ["C1"], "component": "practical"}, {"id": "th", "courses": ["C1"], "component": "theory"}])
        out = self.solve(p, prefs=self.prefer("P3"))
        self.assertLess(self.slots(out, "th")[0], self.slots(out, "lab")[0])

    def test_p4_avoids_long_gaps(self):
        day = [[1, i] for i in range(1, 7)]
        p = problem(grid=day, unavailable=[["x", 1, i] for i in (3, 4, 5, 6)],
                    sessions=[{"id": "a", "courses": ["C1"], "lecturer": "x"}, {"id": "b", "courses": ["C2"]}])
        self.assertEqual(self.slots(self.solve(p, prefs=self.prefer("P4")), "b")[0] in [(1, 3), (1, 4)], True)

    def test_p5_limits_a_cohorts_day(self):
        p = problem(sessions=[{"id": "a", "courses": ["C1"]}, {"id": "b", "courses": ["C2"]}])
        out = self.solve(p, prefs=self.prefer("P5", limit=2))
        self.assertEqual({r["day"] for r in out["placed"]}, {1, 2})

    def test_p6_limits_teaching_in_a_row(self):
        p = problem(grid=[[1, i] for i in range(1, 6)], sessions=[
            {"id": "a", "courses": ["C1"], "lecturer": "x"}, {"id": "b", "courses": ["C3"], "lecturer": "x"}])
        out = self.solve(p, prefs=self.prefer("P6", limit=2))
        self.assertEqual(sorted(r["start"] for r in out["placed"]), [1, 4])

    def test_p7_avoids_first_and_last(self):
        out = self.solve(problem(sessions=[{"id": "a", "courses": ["C1"]}]), prefs=self.prefer("P7"))
        self.assertEqual(self.slots(out, "a")[0][1], 2)

    def test_p8_small_class_small_room(self):
        rooms = [{"id": "HALL", "capacity": 300, "type": "lecture"}, {"id": "S", "capacity": 40, "type": "lecture"}]
        out = self.solve(problem(rooms=rooms, sessions=[{"id": "a", "courses": ["C1"], "expected": 30}]), prefs=self.prefer("P8"))
        self.assertEqual(out["placed"][0]["room"], "S")

    def test_p9_keeps_the_published_slot(self):
        was = [{"session": "a", "day": 2, "start": 2, "room": "R2"}]
        out = self.solve(problem(sessions=[{"id": "a", "courses": ["C1"]}]), prefs=self.prefer("P9"), previous=was)
        self.assertEqual([(r["day"], r["start"], r["room"]) for r in out["placed"]], [(2, 2, "R2")])


class Templates(unittest.TestCase):
    def test_import_templates_solve(self):
        d = HERE.parent.parent / "imports" / "templates"
        p = rules.from_csv(d)
        out = solve.solve(p, time_limit=5, prefs=solve.DEFAULT_PREFS)
        self.assertEqual(out["unplaced"], [])
        self.assertEqual(rules.check(p, out["placed"])["violations"], [])


class FakeQuery:
    def __init__(self, db, name): self.db, self.name, self.f, self.op, self.rng, self.lim = db, name, [], ("select", None), None, None
    def select(self, *_a, **_k): return self
    def eq(self, k, v): self.f.append((k, v)); return self
    def lt(self, k, v): self.before = (k, v); return self
    def order(self, k, desc=False): self.ord = (k, desc); return self
    def limit(self, n): self.lim = n; return self
    def range(self, a, b): self.rng = (a, b); return self
    def insert(self, v): self.op = ("insert", v); return self
    def update(self, v): self.op = ("update", v); return self
    def delete(self): self.op = ("delete", None); return self
    def execute(self):
        kind, v = self.op
        if self.db.fail == (kind, self.name): raise RuntimeError("database said no")
        t = self.db.t.setdefault(self.name, [])
        hit = [r for r in t if all(r.get(k) == x for k, x in self.f)]
        if getattr(self, "before", None): hit = [r for r in hit if r.get(self.before[0], "") < self.before[1]]
        if kind == "insert":
            hit = [{"id": f"{self.name}-{len(t) + i}", **r} for i, r in enumerate(v if isinstance(v, list) else [v])]
            t.extend(hit)
        elif kind == "update":
            for r in hit: r.update(v)
        elif kind == "delete":
            self.db.t[self.name] = [r for r in t if r not in hit]
        elif getattr(self, "ord", None):
            hit = sorted(hit, key=lambda r: str(r.get(self.ord[0])), reverse=self.ord[1])
        if self.rng: hit = hit[self.rng[0]:self.rng[1] + 1]
        if self.lim: hit = hit[:self.lim]
        return type("R", (), {"data": hit, "count": len(hit)})


class FakeDb:
    def __init__(self, fail=None, **tables): self.t, self.fail = tables, fail
    def table(self, name): return FakeQuery(self, name)


def fake_db(**over):
    u = {"university_id": "u"}; s = {"semester_id": "s", **u}
    t = dict(
        semesters=[{"id": "s", "status": "solving", **u}],
        solve_jobs=[{"id": "j", "status": "queued", "created_at": "1", **s}],
        rooms=[{"id": "r1", "code": "R1", "capacity": 50, "type": "lecture", "active": True, **u},
               {"id": "r0", "code": "OFF", "capacity": 900, "type": "lecture", "active": False, **u}],
        lecturers=[{"id": "l1", "name": "No Email", "email": None, **u}],
        courses=[{"id": "c1", "code": "C1", "is_elective": False, **u}, {"id": "c2", "code": "C2", "is_elective": False, **u}],
        programmes=[], cohorts=[], cohort_courses=[], students=[], elective_choices=[], lecturer_availability=[], blocked_slots=[],
        semester_rules=[{"rule_id": "P5", "enabled": True, "weight": 5, "params": {"max_periods_per_day": 6}, **s}],
        periods=[{"id": f"p{i}", "day_of_week": 1, "period_index": i, **s} for i in (1, 2, 3, 4)],
        sessions=[{"id": k, "session_key": k.upper(), "component": "theory", "length_periods": 2, "times_per_week": 1, "required_room_type": "lecture",
                   "lecturer_id": "l1", "group_label": None, "expected_students": 10, **s} for k in ("s1", "s2")],
        session_courses=[{"session_id": "s1", "course_id": "c1", **u}, {"session_id": "s2", "course_id": "c2", **u}],
        timetable_versions=[], placements=[], change_log=[])
    fail = over.pop("fail", None)
    return FakeDb(fail, **{**t, **over})


class Worker(unittest.TestCase):
    def run_job(self, db):
        self.assertTrue(worker.process_one(db, 4))
        return db.t["solve_jobs"][0]

    def test_lecturer_without_email_is_not_double_booked(self):
        db = fake_db()
        job = self.run_job(db)
        self.assertEqual((job["status"], job["quality_score"], job["conflict_report"]), ("done", 100, []))
        self.assertEqual(sorted(p["start_period"] for p in db.t["placements"]), [1, 3])
        self.assertEqual({p["room_id"] for p in db.t["placements"]}, {"r1"})
        self.assertEqual(db.t["semesters"][0]["status"], "review")

    def test_locks_and_reasons_carry_into_the_new_draft(self):
        db = fake_db(timetable_versions=[{"id": "v0", "status": "draft", "created_at": "1", "semester_id": "s", "university_id": "u"}],
                     placements=[{"id": "x", "version_id": "v0", "session_id": "s2", "day_of_week": 1, "start_period": 2, "room_id": "r1",
                                  "locked": True, "override_reason": "agreed", "university_id": "u"}])
        self.run_job(db)
        new = [p for p in db.t["placements"] if p["version_id"] != "v0"]
        kept = next(p for p in new if p["session_id"] == "s2")
        self.assertEqual((kept["start_period"], kept["locked"], kept["override_reason"]), (2, True, "agreed"))

    def test_locks_come_from_the_newest_version(self):
        def version(i, status): return {"id": i, "status": status, "created_at": i, "semester_id": "s", "university_id": "u"}
        def lock(v, start): return {"id": v + "x", "version_id": v, "session_id": "s2", "day_of_week": 1, "start_period": start, "room_id": "r1", "locked": True, "override_reason": None, "university_id": "u"}
        db = fake_db(timetable_versions=[version("1", "draft"), version("2", "published")], placements=[lock("1", 1), lock("2", 3)])
        self.run_job(db)
        self.assertEqual([p["start_period"] for p in db.t["placements"] if p["version_id"] not in "12" and p["session_id"] == "s2"], [3])

    def test_a_published_timetable_stays_visible(self):
        for extra in ({}, {"periods": []}):  # a successful run and a failed one
            db = fake_db(timetable_versions=[{"id": "v0", "status": "published", "created_at": "1", "semester_id": "s", "university_id": "u"}], **extra)
            self.run_job(db)
            self.assertEqual(db.t["semesters"][0]["status"], "published")

    def test_an_error_after_saving_leaves_no_draft(self):
        db = fake_db(fail=("insert", "change_log"))
        self.assertEqual(self.run_job(db)["status"], "failed")
        self.assertEqual(db.t["timetable_versions"], [])

    def test_the_publishable_key_is_refused(self):
        with mock.patch.dict("os.environ", {"SUPABASE_URL": "http://x", "SUPABASE_SERVICE_ROLE_KEY": "sb_publishable_x"}):
            with self.assertRaisesRegex(SystemExit, "secret key"):
                worker.sb_client()

    def test_a_job_left_running_by_a_stopped_worker_is_failed(self):
        old = {"id": "old", "status": "running", "created_at": "0", "updated_at": "2020-01-01T00:00:00+00:00", "semester_id": "s", "university_id": "u"}
        busy = {**old, "id": "busy", "updated_at": "2999-01-01T00:00:00+00:00"}
        db = fake_db(solve_jobs=[old, busy])
        self.assertFalse(worker.process_one(db, 4))
        self.assertEqual([j["status"] for j in db.t["solve_jobs"]], ["failed", "running"])

    def test_nothing_to_solve_fails_and_leaves_no_draft(self):
        db = fake_db(periods=[])
        job = self.run_job(db)
        self.assertEqual(job["status"], "failed")
        self.assertIn("time grid", job["error"])
        self.assertEqual(db.t["timetable_versions"], [])
        self.assertEqual(db.t["semesters"][0]["status"], "setup")

    def test_nothing_placed_is_a_failure_with_reasons(self):
        db = fake_db(rooms=[{"id": "r1", "code": "R1", "capacity": 5, "type": "lecture", "active": True, "university_id": "u"}])
        job = self.run_job(db)
        self.assertEqual(job["status"], "failed")
        self.assertEqual({c["session_key"] for c in job["conflict_report"]}, {"S1", "S2"})
        self.assertEqual(db.t["timetable_versions"], [])

    def test_database_error_cleans_up_and_hides_the_traceback(self):
        db = fake_db(fail=("insert", "placements"))
        job = self.run_job(db)
        self.assertEqual(job["status"], "failed")
        self.assertNotIn("Traceback", job["error"])
        self.assertEqual(db.t["timetable_versions"], [])
        self.assertEqual(db.t["semesters"][0]["status"], "setup")


if __name__ == "__main__":
    unittest.main()
