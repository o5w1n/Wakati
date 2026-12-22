import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildRuleBook, checkRules, precheck } from "../src/lib/rules.ts";

const { base, cases } = JSON.parse(readFileSync(new URL("../../solver/tests/cases.json", import.meta.url), "utf8"));
const pairs = (vs) => vs.map((v) => JSON.stringify([v.rule ?? v[0], [...(v.sessions ?? v[1])].sort()])).sort();

for (const c of cases) {
  test(c.name, () => {
    const got = checkRules(buildRuleBook({ ...base, ...c }), c.placements);
    assert.deepEqual(pairs(got.violations), pairs(c.expect));
    assert.deepEqual(pairs(got.overridden), pairs(c.overridden ?? []));
    if (c.unplaced) assert.deepEqual(Object.fromEntries(got.unplaced.map((u) => [u.session, u.missing])), c.unplaced);
  });
}

test("the editor's rule book carries no student details", () => {
  const book = buildRuleBook({ ...base, students: [{ cohort: "CS-100", courses: ["E1", "E2"] }], sessions: [{ id: "a", courses: ["E1"] }, { id: "b", courses: ["E2"] }] });
  assert.equal("students" in book, false);
  assert.deepEqual(book.clashes.a.b, { rule: "H4", shared: 1 });
});

test("pre-check stops only when nothing can be generated", () => {
  const one = precheck(buildRuleBook({ ...base, sessions: [{ id: "a", courses: ["C1"], expected: 500 }, { id: "b", courses: ["C3"], roomType: "computer_lab", expected: 41, lecturer: "x" }] }));
  assert.deepEqual(one.fatal, []);
  assert.match(one.warnings.join(" "), /largest lecture room seats 100.*largest computer lab room seats 40/);
  assert.equal(precheck(buildRuleBook({ ...base, grid: [], rooms: [], sessions: [] })).fatal.length, 3);
});
