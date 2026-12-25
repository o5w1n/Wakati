import Link from "next/link";
import { Plus } from "lucide-react";
import { ClosingCta, Section, SitePage, ctaCls, quietCls } from "@/components/marketing/site";
import { ExampleWeek } from "@/components/marketing/week";
import { TryAMove } from "@/components/marketing/try-a-move";

const STEPS = [
  ["Set up once", "Import lecturers, rooms, courses, cohorts and classes from CSV files. A bad row is reported by file and line."],
  ["Collect availability", "Each lecturer marks every period of the week as available, preferred or unavailable."],
  ["Generate", "Wakati checks your data for impossible inputs, then builds a draft and lists anything it could not place."],
  ["Adjust", "Drag classes where you want them. A clash is marked with its reason, and you can lock what should not move."],
  ["Publish", "The draft goes to review, gets a final clash check, and then reaches lecturers and students."],
];

const PEOPLE = [
  ["Registry", "Runs the semester", ["Imports the data and generates drafts", "Edits, locks and publishes", "Sees which electives share students", "Exports the timetable as CSV for Excel"]],
  ["Lecturers and HODs", "Teach and review", ["Lecturers mark when they can teach", "Lecturers see their own week", "HODs view the timetable by course, level or cohort", "Both can look up what is in any room"]],
  ["Students", "Go to class", ["See the classes for their cohort and electives", "Look up any room's timetable", "Get a notice when a new timetable is published", "Sign up with a code from the Registry"]],
] as const;

const FAQS = [
  ["Can we import what we already have?", "Yes, as CSV, which Excel can save from any sheet. If a row has a problem, you are told which file and line."],
  ["What if everything cannot fit?", "Wakati places as many classes as it can and lists each one it left out, with what stood in the way. You decide what to change."],
  ["Can we change the timetable after publishing?", "Yes. Lock what should stay, generate a new draft, adjust it and publish that. Each draft is a new version, and earlier ones stay in the history."],
  ["Can one university see another's data?", "No. Each institution has its own people, rooms and timetables, and the database enforces that separation."],
  ["Does it do exam timetables?", "Not yet. Wakati builds weekly lecture timetables."],
  ["Does it connect to our student portal?", "Not yet. Lecturers and students sign in to Wakati directly, and data comes in by CSV import."],
];

export default function Landing() {
  return (
    <SitePage>
      <div className="mx-auto max-w-6xl px-5 pb-16 pt-12 sm:px-6 md:pt-20">
        <div className="grid items-end gap-6 md:grid-cols-[1.35fr_1fr] md:gap-12">
          <h1 className="text-[36px] font-bold leading-[1.05] tracking-[-0.02em] text-heading md:text-[60px]">
            The semester timetable, without the clashes.
          </h1>
          <div>
            <p className="text-[16px] leading-relaxed">
              Wakati places your university&rsquo;s classes around lecturers, rooms and students. Your Registry checks
              the draft, moves what it wants, and publishes.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/create-institution" className={ctaCls}>Create your institution</Link>
              <a href="#try" className={quietCls}>Try moving a class</a>
            </div>
          </div>
        </div>
        <div className="mt-12">
          <ExampleWeek />
        </div>
      </div>

      <div id="try">
        <Section
          tinted
          title="Move a class. Wakati says what breaks."
          lead="Drag a block, or select one and then choose a time. This runs the same rule check the app runs before it lets you publish."
        >
          <TryAMove />
        </Section>
      </div>

      <Section title="A semester, from course list to published week">
        <ol className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="border-t-2 border-heading pt-4">
              <span className="text-[13px] font-semibold tabular-nums text-primary">{i + 1}</span>
              <h3 className="mt-1 text-[16px] font-bold text-heading">{t}</h3>
              <p className="mt-2 text-[14px] leading-relaxed">{d}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        tinted
        title="Electives share a slot only when no student takes both"
        lead="Keeping every elective apart uses up the week. Wakati reads who chose what, so it can run two at once when that is safe and keep them apart when it is not."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-cardline bg-page p-5">
            <div className="grid grid-cols-2 gap-2 text-[13px] font-semibold text-heading">
              <span className="rounded-md border border-[#ebd0a3] bg-[#fbeedb] px-3 py-3">Machine Learning</span>
              <span className="rounded-md border border-[#dfbfd3] bg-[#f4e4ef] px-3 py-3">Cryptography</span>
            </div>
            <p className="mt-3 text-[14px]"><strong className="text-heading">0 students take both.</strong> Same period, two rooms, two lecturers.</p>
          </div>
          <div className="rounded-xl border border-cardline bg-page p-5">
            <div className="grid gap-2 text-[13px] font-semibold text-heading">
              <span className="rounded-md border border-[#bac5ee] bg-[#e3e8fb] px-3 py-1.5">Data Mining</span>
              <span className="rounded-md border border-[#aed6c9] bg-[#ddf0ea] px-3 py-1.5">Cloud Computing</span>
            </div>
            <p className="mt-3 text-[14px]"><strong className="text-heading">12 students take both.</strong> Different periods, so nobody has to choose.</p>
          </div>
        </div>
      </Section>

      <Section title="The same timetable, three ways in">
        <div className="divide-y divide-cardline border-y border-cardline">
          {PEOPLE.map(([who, does, items]) => (
            <div key={who} className="grid gap-4 py-7 md:grid-cols-[280px_1fr]">
              <div>
                <h3 className="text-[18px] font-bold text-heading">{who}</h3>
                <p className="text-[14px] text-muted">{does}</p>
              </div>
              <ul className="grid gap-x-8 gap-y-2 text-[14px] text-heading sm:grid-cols-2">
                {items.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>

      <Section tinted title="Questions a Registry asks first">
        <div className="max-w-3xl divide-y divide-cardline border-y border-cardline">
          {FAQS.map(([q, a]) => (
            <details key={q} className="group">
              <summary className="flex list-none items-center justify-between gap-4 py-4 text-[15px] font-semibold text-heading [&::-webkit-details-marker]:hidden">
                {q}
                <Plus size={18} aria-hidden className="shrink-0 text-muted transition-transform duration-200 group-open:rotate-45 motion-reduce:transition-none" />
              </summary>
              <p className="pb-4 pr-8 text-[14px] leading-relaxed">{a}</p>
            </details>
          ))}
        </div>
      </Section>

      <ClosingCta
        title="Try it on last semester's data"
        body="Create your institution, import your courses and rooms, and generate a draft. Then compare it with the week you built by hand."
      />
    </SitePage>
  );
}
