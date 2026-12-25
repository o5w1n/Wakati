import type { Metadata } from "next";
import { ClosingCta, Section, SitePage } from "@/components/marketing/site";

export const metadata: Metadata = {
  title: "For institutions",
  description: "What a university needs to start using Wakati, what comes out, and how data and access are handled.",
};

const NEED = [
  ["Rooms", "Capacity and type for each, including labs.", "rooms.csv"],
  ["Lecturers", "Name, email, department and employment type.", "lecturers.csv"],
  ["Courses and programmes", "Codes, titles, levels and which are electives.", "programmes.csv, courses.csv"],
  ["Cohorts", "Each programme and level, with its core courses.", "cohorts.csv, cohort_courses.csv"],
  ["Classes", "Length, times a week, lecturer, group and expected size.", "sessions.csv, session_courses.csv"],
  ["Elective choices", "Which student takes which elective.", "students.csv, elective_choices.csv"],
  ["The time grid", "Your days and periods, plus anything blocked.", "periods.csv, blocked_slots.csv"],
];

const ACCESS = [
  ["Separate by institution", "Your people, rooms and timetables are not visible to any other institution on Wakati."],
  ["Access by role", "Registry, HOD, lecturer and student accounts each see and change only what their role allows."],
  ["Joining is controlled", "People join with an access code or invite from your Registry, or send a request that the Registry approves."],
  ["Student data", "Student records are used to work out who attends what, and to show each student their own week."],
];

export default function ForInstitutions() {
  return (
    <SitePage current="/for-institutions">
      <div className="mx-auto max-w-6xl px-5 pb-6 pt-14 sm:px-6">
        <h1 className="max-w-2xl text-[36px] font-bold leading-tight tracking-tight text-heading md:text-[48px]">
          For the office that owns the timetable
        </h1>
        <p className="mt-4 max-w-2xl text-[16px] leading-relaxed">
          Wakati is for registries and academic offices that place classes by hand or in spreadsheets, across several
          programmes and levels that share rooms and lecturers.
        </p>
      </div>

      <Section title="What to bring" lead="Most of the work of a first run is gathering this. Each item is imported as CSV, with these file names.">
        <div className="overflow-hidden rounded-xl border border-cardline bg-card">
          {NEED.map(([what, detail, file]) => (
            <div key={what} className="grid gap-1 border-b border-cardline px-5 py-4 last:border-0 md:grid-cols-[220px_1fr_260px] md:gap-6">
              <h3 className="text-[15px] font-bold text-heading">{what}</h3>
              <p className="text-[14px]">{detail}</p>
              <p className="font-mono text-xs text-muted md:pt-0.5">{file}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section tinted title="Your data and who can reach it">
        <dl className="grid gap-x-12 gap-y-8 md:grid-cols-2">
          {ACCESS.map(([t, d]) => (
            <div key={t} className="border-t-2 border-heading pt-4">
              <dt className="text-[16px] font-bold text-heading">{t}</dt>
              <dd className="mt-1.5 text-[14px] leading-relaxed">{d}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="What it does not do yet" lead="Better to know before you plan around it.">
        <ul className="max-w-2xl space-y-3 text-[15px] text-heading">
          <li className="border-l-2 border-primary pl-4">Exam timetables and invigilation.</li>
          <li className="border-l-2 border-primary pl-4">A direct link to your student information system. Data comes in by CSV.</li>
          <li className="border-l-2 border-primary pl-4">Single-class cancellations or one-off room bookings.</li>
          <li className="border-l-2 border-primary pl-4">PDF export. Exports are CSV.</li>
        </ul>
      </Section>

      <ClosingCta title="Start with one semester" body="Create your institution and you become its first Registry administrator." />
    </SitePage>
  );
}
