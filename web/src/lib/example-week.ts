import { buildRuleBook, type RulePlacement } from "@/lib/rules";

/** Made-up classes for the public pages. The rule checker that runs on them is the real one. */
export const PERIODS = [
  "08:00", "09:10", "10:20", "11:30", "12:40", "13:50", "15:00", "16:10", "17:20",
];
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];

export interface ExampleClass {
  id: string;
  code: string;
  title: string;
  lecturer: string;
  room: string;
  day: number;
  start: number;
  tone: "a" | "b" | "c" | "d";
  tag?: string;
}

export const WEEK: ExampleClass[] = [
  { id: "os", code: "CS 301", title: "Operating Systems", lecturer: "Dr Mensah", room: "L-204", day: 1, start: 1, tone: "a" },
  { id: "db", code: "CS 303", title: "Database Systems", lecturer: "Ms Addo", room: "Lab 1", day: 1, start: 4, tone: "b", tag: "Practical" },
  { id: "ml", code: "CS 411", title: "Machine Learning", lecturer: "Dr Owusu", room: "A-12", day: 2, start: 2, tone: "c", tag: "Elective" },
  { id: "cr", code: "CS 415", title: "Cryptography", lecturer: "Dr Asante", room: "L-101", day: 2, start: 2, tone: "d", tag: "Elective" },
  { id: "nw", code: "CS 305", title: "Computer Networks", lecturer: "Mr Boateng", room: "L-204", day: 2, start: 6, tone: "a" },
  { id: "se", code: "CS 307", title: "Software Engineering", lecturer: "Dr Asante", room: "L-101", day: 3, start: 1, tone: "b" },
  { id: "os2", code: "CS 301", title: "Operating Systems", lecturer: "Dr Mensah", room: "Lab 1", day: 3, start: 6, tone: "a", tag: "Practical" },
  { id: "al", code: "CS 309", title: "Algorithms", lecturer: "Dr Owusu", room: "L-101", day: 4, start: 3, tone: "c" },
  { id: "db2", code: "CS 303", title: "Database Systems", lecturer: "Ms Addo", room: "L-204", day: 4, start: 7, tone: "b" },
  { id: "pr", code: "CS 401", title: "Project Seminar", lecturer: "Dr Mensah", room: "A-12", day: 5, start: 1, tone: "d" },
  { id: "al2", code: "CS 309", title: "Algorithms", lecturer: "Dr Owusu", room: "Lab 1", day: 5, start: 4, tone: "c", tag: "Practical" },
];

const DEMO_IDS = ["os", "ml", "cr", "se", "al"];

/** The smaller week visitors can rearrange: Monday to Thursday, first six periods. */
export const DEMO_DAYS = 4;
export const DEMO_PERIODS = 6;
export const DEMO_CLASSES: ExampleClass[] = WEEK.filter((c) => DEMO_IDS.includes(c.id)).map((c) =>
  c.id === "al" ? { ...c, day: 4 } : c,
);

export const demoBook = buildRuleBook({
  grid: Array.from({ length: DEMO_DAYS }, (_, d) =>
    Array.from({ length: DEMO_PERIODS }, (_, p): [number, number] => [d + 1, p + 1]),
  ).flat(),
  rooms: [
    { id: "L-204", capacity: 80, type: "lecture" },
    { id: "L-101", capacity: 60, type: "lecture" },
    { id: "A-12", capacity: 40, type: "lecture" },
  ],
  sessions: [
    { id: "os", name: "CS 301", courses: ["CS301"], expected: 64, lecturer: "mensah", lecturerName: "Dr Mensah" },
    { id: "ml", name: "CS 411", courses: ["CS411"], expected: 32, lecturer: "owusu", lecturerName: "Dr Owusu" },
    { id: "cr", name: "CS 415", courses: ["CS415"], expected: 28, lecturer: "asante", lecturerName: "Dr Asante" },
    { id: "se", name: "CS 307", courses: ["CS307"], expected: 58, lecturer: "asante", lecturerName: "Dr Asante" },
    { id: "al", name: "CS 309", courses: ["CS309"], expected: 55, lecturer: "owusu", lecturerName: "Dr Owusu" },
  ],
  electives: ["CS411", "CS415"],
  cohorts: { CS301: ["cs300"], CS307: ["cs300"], CS309: ["cs300"] },
  students: [
    { cohort: "cs400", courses: ["CS411"] },
    { cohort: "cs400", courses: ["CS415"] },
  ],
  unavailable: [["mensah", 4, 1], ["mensah", 4, 2], ["mensah", 4, 3], ["mensah", 4, 4], ["mensah", 4, 5], ["mensah", 4, 6]],
  blocked: [],
});

export const toPlacement = (c: ExampleClass): RulePlacement => ({
  session: c.id,
  day: c.day,
  start: c.start,
  room: c.room,
});
