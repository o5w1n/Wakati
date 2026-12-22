"""Independent checker (NFR-1): re-verifies a timetable against the hard rules in rules.py.
Usage: python solver/checker.py placements.json csv_dir
Exit 0 = clean, 1 = violations. JSON to stdout. Clashes with a logged override are listed, not failed.
"""
import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rules  # noqa: E402


def main():
    if len(sys.argv) < 3:
        print("usage: checker.py placements.json csv_dir"); return 2
    data = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    problem = rules.from_csv(sys.argv[2])
    placed = data["placed"] if isinstance(data, dict) else data
    unknown = sorted({p["session"] for p in placed} - set(problem.sessions))
    if unknown:
        print(json.dumps({"ok": False, "unknown_sessions": unknown}, indent=2)); return 1
    result = rules.check(problem, placed)
    print(json.dumps({"ok": not result["violations"], "checked": len(placed), **result}, indent=2))
    return 1 if result["violations"] else 0


if __name__ == "__main__":
    sys.exit(main())
