"""Pre-check the inputs before solving (FR-2.6, FR-7.7).
Usage: python solver/precheck.py imports/templates
Prints {ok, fatal[], warnings[]}. Fatal = nothing can be generated; warnings = classes that will be left out or are tight.
"""
import json, sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import rules  # noqa: E402

if __name__ == "__main__":
    out = rules.precheck(rules.from_csv(sys.argv[1] if len(sys.argv) > 1 else "imports/templates"))
    print(json.dumps(out, indent=2))
    sys.exit(0 if out["ok"] else 1)
