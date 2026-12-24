import type { Metadata } from "next";
import { ClosingCta, SitePage } from "@/components/marketing/site";

export const metadata: Metadata = {
  title: "Features",
  description: "What Wakati does, in the order a Registry uses it: import, availability, generation, editing, review, publishing and export.",
};

const PARTS = [
  {
    id: "setup",
    title: "Set up the semester",
    body: "Your lecturers, rooms and courses are entered once and kept. Each semester adds its own periods, classes and elective choices.",
    points: ["CSV templates with errors reported by file and line", "Rooms with capacity and type, so practicals land in labs", "Cross-listed courses, groups, theory and practical classes", "Blocked periods for institution-wide events"],
  },
  {
    id: "availability",
    title: "Collect availability",
    body: "Lecturers fill in the week before anything is generated, so the first draft already respects it.",
    points: ["Available, preferred or unavailable for every period", "Mark a whole day off in one click", "The generator never breaks Unavailable, and uses Preferred where it can"],
  },
  {
    id: "generate",
    title: "Check, then generate",
    body: "A pre-check finds inputs that can never work, such as a class of 120 when your largest room seats 80. Then the solver builds a draft.",
    points: ["No lecturer, room or cohort in two places at once", "Two-period classes stay two periods", "Fewer long gaps, better spread across the week, sensible room sizes", "Each class it cannot place is listed with what stood in the way"],
  },
  {
    id: "edit",
    title: "Edit by hand",
    body: "The draft is a starting point. Move what you know better about.",
    points: ["Drag a class to another day or period", "A clash is marked in red with the rule it breaks", "Override a rule only by giving a reason", "Lock classes so the next generation leaves them alone"],
  },
  {
    id: "publish",
    title: "Review and publish",
    body: "A version moves from draft to under review to published. Publishing runs the clash check again.",
    points: ["A version with unexplained clashes cannot be published", "Version history for each semester", "Everyone in the institution gets a notice in Wakati"],
  },
  {
    id: "share",
    title: "Share and export",
    body: "Lecturers and students sign in and see their own week, on a phone or a computer.",
    points: ["Personal timetables for lecturers and students", "Any room's timetable, searchable by day and time", "CSV export of the whole grid, per lecturer or per room"],
  },
];

export default function Features() {
  return (
    <SitePage current="/features">
      <div className="mx-auto max-w-6xl px-5 pb-20 pt-14 sm:px-6">
        <h1 className="max-w-2xl text-[36px] font-bold leading-tight tracking-tight text-heading md:text-[48px]">
          What Wakati does, in the order you use it
        </h1>
        <div className="mt-12 grid gap-10 md:grid-cols-[220px_1fr]">
          <nav aria-label="On this page" className="hidden md:block">
            <ul className="sticky top-24 space-y-2 border-l border-rule text-[14px]">
              {PARTS.map((p) => (
                <li key={p.id}>
                  <a href={`#${p.id}`} className="-ml-px block border-l-2 border-transparent pl-4 hover:border-primary hover:text-heading">
                    {p.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="divide-y divide-cardline">
            {PARTS.map((p) => (
              <section key={p.id} id={p.id} className="reveal py-10 first:pt-0">
                <h2 className="text-2xl font-bold tracking-tight text-heading">{p.title}</h2>
                <p className="mt-2 max-w-xl text-[15px] leading-relaxed">{p.body}</p>
                <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                  {p.points.map((t) => (
                    <li key={t} className="border-l-2 border-rule pl-3 text-[14px] leading-snug text-heading">
                      {t}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </div>
      <ClosingCta title="See it with your own courses" body="Create your institution and import your data to generate a first draft." />
    </SitePage>
  );
}
