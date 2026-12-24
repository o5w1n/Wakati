import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildRuleBook, checkRules, precheck, slotOptions } from "../src/lib/rules.ts";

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

const at = (options, day, start) => options.find((o) => o.day === day && o.start === start);

test("slot options agree with the full check, for every slot", () => {
  const sessions = [
    { id: "a", courses: ["C1"], lecturer: "x", expected: 50 }, { id: "b", courses: ["C2"], lecturer: "y" },
    { id: "c", courses: ["C3"], lecturer: "x" }, { id: "d", courses: ["E1"], lecturer: "z" },
  ];
  const book = buildRuleBook({ ...base, sessions, unavailable: [["x", 2, 3]], blocked: [[1, 4, null]] });
  const others = [{ session: "b", day: 1, start: 1, room: "R1" }, { session: "c", day: 2, start: 1, room: "R2" }, { session: "d", day: 1, start: 2, room: "R2" }];
  const options = slotOptions(book, others, "a", "R1");
  assert.equal(options.length, 8);
  for (const o of options) {
    const full = checkRules(book, [...others, { session: "a", day: o.day, start: o.start, room: o.room }]).violations.filter((v) => v.placements.includes(3));
    assert.equal(o.problems.length, full.length, `day ${o.day} period ${o.start}`);
    assert.deepEqual([...o.clashes].sort(), [...new Set(full.flatMap((v) => v.placements))].filter((i) => i !== 3).sort());
  }
});

test("a taken room is swapped for the smallest free one that fits", () => {
  const rooms = [...base.rooms, { id: "BIG", capacity: 500, type: "lecture" }, { id: "TINY", capacity: 5, type: "lecture" }, { id: "SHUT", capacity: 60, type: "lecture", active: false }];
  const book = buildRuleBook({ ...base, rooms, sessions: [{ id: "a", courses: ["C1"], expected: 50 }, { id: "b", courses: ["C3"] }] });
  const options = slotOptions(book, [{ session: "b", day: 1, start: 1, room: "R1" }], "a", "R1");
  assert.equal(at(options, 1, 1).room, "R2");
  assert.deepEqual(at(options, 1, 1).problems, []);
  assert.equal(at(options, 1, 3).room, "R1");
});

test("an old override does not hide a clash from the suggestions", () => {
  const book = buildRuleBook({ ...base, sessions: [{ id: "a", courses: ["C1"], lecturer: "x" }, { id: "b", courses: ["C3"], lecturer: "x" }] });
  const options = slotOptions(book, [{ session: "b", day: 1, start: 1, room: "R1", override: "agreed" }], "a", "R2");
  assert.equal(at(options, 1, 1).problems.length, 1);
});

test("preferences are noted only when switched on", () => {
  const data = { ...base, sessions: [{ id: "a", courses: ["C1"], lecturer: "x", times: 2 }], preferred: [["x", 1, 2], ["x", 1, 3]] };
  const others = [{ session: "a", day: 2, start: 1, room: "R1" }];
  assert.ok(slotOptions(buildRuleBook(data), others, "a", null).every((o) => o.notes.length === 0));
  const book = buildRuleBook({ ...data, prefs: { P1: { weight: 10 }, P2: { weight: 8 }, P6: { weight: 5, limit: 3 }, P7: { weight: 3 } } });
  const options = slotOptions(book, others, "a", null);
  assert.deepEqual([at(options, 1, 2).cost, at(options, 1, 1).cost], [0, 13]);
  assert.equal(at(options, 2, 3).cost, 10 + 8 + 5 + 3);
});
