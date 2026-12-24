"""Wakati solver worker: polls solve_jobs, runs the solver, writes draft versions.

Usage:
  set SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...
  python solver/worker.py [--once] [--time-limit 60] [--poll 10]

--once runs a single pass (one queued job max) then exits. Default loops forever.
Requires: ortools, supabase (pip install ortools supabase).

Loop per job:
  1. claim the oldest queued job (status -> running)
  2. read the semester and turn it into a rules.Problem
  3. solve, keeping the locked classes of the version open in the editor
  4. re-check the result against the hard rules
  5. write a new draft version and mark the job done, or mark it failed and leave nothing behind
Safety: never touches existing versions; always creates a new draft.
"""
import argparse, os, sys, time, traceback
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rules, solve  # noqa: E402

def need(name):
    v = (os.environ.get(name) or "").strip().strip('"').strip("'")
    if not v:
        print(f"missing env {name}", file=sys.stderr); sys.exit(1)
    return v

def sb_client():
    from supabase import create_client
    url, key = need("SUPABASE_URL"), need("SUPABASE_SERVICE_ROLE_KEY")
    if key.startswith("sb_publishable_"):  # it connects, but sees no jobs, so the worker would wait forever
        sys.exit("SUPABASE_SERVICE_ROLE_KEY holds the publishable key. Use the secret key, which starts with sb_secret_.")
    return create_client(url, key)

ORDER = {"session_courses": "session_id", "cohort_courses": "cohort_id", "elective_choices": "student_id",
         "lecturer_availability": "lecturer_id", "semester_rules": "rule_id"}

def table(sb, name, **eq):
    out, page = [], 0
    while True:
        q = sb.table(name).select("*")
        for k, v in eq.items():
            q = q.eq(k, v)
        # Pages need a fixed order, or rows can repeat or go missing between them.
        q = q.order(ORDER.get(name, "id"))
        if name in ("session_courses", "cohort_courses", "elective_choices"):
            q = q.order("course_id")
        if name == "lecturer_availability":
            q = q.order("day_of_week").order("period_index")
        rows = q.range(page * 1000, page * 1000 + 999).execute().data or []
        out.extend(rows)
        if len(rows) < 1000:
            return out
        page += 1

def now():
    return datetime.now(timezone.utc).isoformat()

def fail_abandoned(sb, time_limit):
    """A worker that was stopped mid-run leaves its job on "running", which would block new runs for that semester."""
    cutoff = (datetime.now(timezone.utc) - timedelta(seconds=time_limit * 2 + 600)).isoformat()
    for job in sb.table("solve_jobs").select("*").eq("status", "running").lt("updated_at", cutoff).execute().data or []:
        fail(sb, job, "The solver was stopped before it finished. Run it again.")

def claim_job(sb):
    r = sb.table("solve_jobs").select("*").eq("status", "queued").order("created_at").limit(1).execute()
    jobs = r.data or []
    if not jobs:
        return None
    job = jobs[0]
    u = sb.table("solve_jobs").update({"status": "running", "progress": 5, "updated_at": now()}).eq("id", job["id"]).eq("status", "queued").execute()
    if not (u.data or []):
        return None  # someone else claimed it
    return job

LIMIT_PARAM = {"P5": "max_periods_per_day", "P6": "max_consecutive"}

def load(sb, uni, sem):
    """Everything the solver needs, keyed by database ids so that missing emails or repeated names cannot confuse it."""
    lecturers = {r["id"]: r["name"] for r in table(sb, "lecturers", university_id=uni)}
    student_cohort = {r["id"]: r.get("cohort_id") for r in table(sb, "students", university_id=uni)}
    courses, cohorts, choices = defaultdict(list), defaultdict(list), defaultdict(list)
    for r in table(sb, "session_courses", university_id=uni): courses[r["session_id"]].append(r["course_id"])
    for r in table(sb, "cohort_courses", university_id=uni): cohorts[r["course_id"]].append(r["cohort_id"])
    for r in table(sb, "elective_choices", semester_id=sem): choices[r["student_id"]].append(r["course_id"])
    avail = table(sb, "lecturer_availability", semester_id=sem)
    def cells(status): return [(r["lecturer_id"], r["day_of_week"], r["period_index"]) for r in avail if r["status"] == status]
    problem = rules.Problem({
        "grid": [(r["day_of_week"], r["period_index"]) for r in table(sb, "periods", semester_id=sem)],
        "rooms": [{**{k: r[k] for k in ("id", "capacity", "type", "active")}, "name": r["code"]} for r in table(sb, "rooms", university_id=uni)],
        "sessions": [{"id": s["id"], "name": s["session_key"], "courses": courses[s["id"]], "length": s["length_periods"], "times": s["times_per_week"],
                      "roomType": s["required_room_type"], "expected": s["expected_students"], "lecturer": s.get("lecturer_id"),
                      "lecturerName": lecturers.get(s.get("lecturer_id")), "group": s.get("group_label"), "component": s.get("component") or "theory"}
                     for s in table(sb, "sessions", semester_id=sem)],
        "electives": [r["id"] for r in table(sb, "courses", university_id=uni) if r.get("is_elective")],
        "cohorts": cohorts,
        "students": [{"cohort": student_cohort.get(i), "courses": cs} for i, cs in choices.items()],
        "unavailable": cells("unavailable"), "preferred": cells("preferred"),
        "blocked": [(r["day_of_week"], r["period_index"], r.get("room_id")) for r in table(sb, "blocked_slots", semester_id=sem)],
    })
    prefs = {r["rule_id"]: {"weight": r["weight"] if r["enabled"] else 0, "limit": (r.get("params") or {}).get(LIMIT_PARAM.get(r["rule_id"], ""))}
             for r in table(sb, "semester_rules", semester_id=sem) if r["rule_id"].startswith("P")}
    return problem, prefs

def versions(sb, sem):
    return sb.table("timetable_versions").select("id,status").eq("semester_id", sem).order("created_at", desc=True).execute().data or []

def placements(sb, version, **eq):
    return [{"session": r["session_id"], "day": r["day_of_week"], "start": r["start_period"], "room": r["room_id"], "override": r.get("override_reason")}
            for r in table(sb, "placements", version_id=version["id"], **eq)] if version else []

def settle_semester(sb, sem):
    """Students only see semesters marked published, so a semester with a live timetable must stay that way."""
    have = {v["status"] for v in versions(sb, sem)}
    status = "published" if "published" in have else "review" if have else "setup"
    sb.table("semesters").update({"status": status}).eq("id", sem).execute()

def fail(sb, job, message, report=()):
    sb.table("solve_jobs").update({"status": "failed", "progress": 100, "error": message, "conflict_report": list(report), "updated_at": now()}).eq("id", job["id"]).execute()
    settle_semester(sb, job["semester_id"])
    print(f"job {job['id']} failed: {message}", flush=True)

def save_draft(sb, job, out):
    uni, sem = job["university_id"], job["semester_id"]
    note = f"solver {out['status']}, {len(out['placed'])} placed" + (f". {out['notes']}" if out.get("notes") else "")
    version = sb.table("timetable_versions").insert({"university_id": uni, "semester_id": sem, "status": "draft", "quality_score": out["score"], "notes": note}).execute().data[0]["id"]
    try:
        sb.table("placements").insert([{
            "university_id": uni, "version_id": version, "session_id": p["session"], "day_of_week": p["day"], "start_period": p["start"],
            "room_id": p["room"], "locked": p["locked"], "override_reason": p.get("override")} for p in out["placed"]]).execute()
    except Exception:
        sb.table("timetable_versions").delete().eq("id", version).execute()
        raise
    return version

def run_job(sb, job, time_limit):
    uni, sem = job["university_id"], job["semester_id"]
    problem, prefs = load(sb, uni, sem)
    have = versions(sb, sem)
    editing = next((v for v in have if v["status"] == "draft"), have[0] if have else None)  # same choice as the editor page
    live = next((v for v in have if v["status"] == "published"), None)
    locked = placements(sb, editing, locked=True)
    sb.table("solve_jobs").update({"progress": 15, "updated_at": now()}).eq("id", job["id"]).execute()

    out = solve.solve(problem, time_limit, prefs, locked, placements(sb, live))
    if "fatal" in out:
        return fail(sb, job, " ".join(out["fatal"]))
    report = [{"session_key": problem.name(u["session"]), "missing": u["missing"], "reason": u["reason"]} for u in out["unplaced"]]
    if not out["placed"]:
        return fail(sb, job, "None of the classes could be placed.", report)
    keep = {i for i, p in enumerate(out["placed"]) if p["locked"]}
    for v in rules.check(problem, out["placed"])["violations"]:
        if not set(v["placements"]) <= keep:
            raise RuntimeError(f"solver output breaks {v['rule']}: {v['message']}")
        report.append({"session_key": problem.name(v["sessions"][0]), "missing": 0, "reason": f"Locked in place with a clash. {v['message']}"})

    version = save_draft(sb, job, out)
    try:
        sb.table("solve_jobs").update({"status": "done", "progress": 100, "quality_score": out["score"], "conflict_report": report, "version_id": version, "updated_at": now()}).eq("id", job["id"]).execute()
        settle_semester(sb, sem)
        lost = sum(u["missing"] for u in out["unplaced"])
        sb.table("change_log").insert({"university_id": uni, "version_id": version, "actor": job.get("created_by"),
            "action": f"Solve job finished: {len(out['placed'])} classes placed, {lost} left out"}).execute()
    except Exception:
        sb.table("timetable_versions").delete().eq("id", version).execute()
        raise
    print(f"job {job['id']} done: {out['status']}, {len(out['placed'])} placed, {lost} left out", flush=True)

def process_one(sb, time_limit):
    fail_abandoned(sb, time_limit)
    job = claim_job(sb)
    if not job:
        return False
    print(f"claimed job {job['id']} semester {job['semester_id']}", flush=True)
    try:
        run_job(sb, job, time_limit)
    except Exception:
        traceback.print_exc()  # details stay in the worker's log; the page shows the short version
        fail(sb, job, "Something went wrong while generating. The details are in the solver's log.")
    return True

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--once", action="store_true")
    ap.add_argument("--time-limit", type=int, default=60)
    ap.add_argument("--poll", type=int, default=10)
    a = ap.parse_args()
    sb = sb_client()
    print("worker up, polling for queued jobs…", flush=True)
    while True:
        try:
            worked = process_one(sb, a.time_limit)
        except Exception:
            traceback.print_exc()
            worked = False
        if a.once:
            return
        time.sleep(0 if worked else a.poll)

if __name__ == "__main__":
    main()
