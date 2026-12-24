import type { Metadata } from "next";
import { ClosingCta, SitePage } from "@/components/marketing/site";

export const metadata: Metadata = {
  title: "About",
  description: "Why Wakati exists: university timetables placed by hand, with nothing checking them.",
};

export default function About() {
  return (
    <SitePage current="/about">
      <article className="mx-auto max-w-2xl px-5 pb-20 pt-16 sm:px-6">
        <h1 className="text-[36px] font-bold leading-tight tracking-tight text-heading md:text-[48px]">Why we built Wakati</h1>
        <div className="mt-8 space-y-5 text-[17px] leading-[1.75]">
          <p>
            At Academic City, the semester timetable was placed by hand. Coordinators had to keep every student group,
            lecturer and room from being booked twice, across four levels and every programme, with nothing checking the
            work.
          </p>
          <p>
            So compromises crept in. Many classes that should run for two hours ran for one, because no clean two-hour
            block could be found.
          </p>
          <p>
            Wakati hands the checking to the system and leaves the decisions with the Registry. A class&rsquo;s length is
            a requirement. When something cannot fit, it is named, with the reason, so a person can decide what gives.
          </p>
          <p>
            <em>Wakati</em> is Swahili for time. It is built starting with Academic City, for universities that share the
            same problem.
          </p>
        </div>
      </article>
      <ClosingCta title="Timetabling your own university?" body="Set up your institution, or join one with the code your Registry gave you." />
    </SitePage>
  );
}
