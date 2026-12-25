import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Building2, KeyRound, Mail } from "lucide-react";
import { SitePage } from "@/components/marketing/site";

export const metadata: Metadata = {
  title: "Get started",
  description: "Create your institution on Wakati, or join one with an access code or invite.",
};

const OPTIONS = [
  { href: "/join", icon: KeyRound, title: "Join with an access code", body: "For students, lecturers and HODs. You need your institution code and the access code from your Registry." },
  { href: "/create-institution", icon: Building2, title: "Create your institution", body: "For a Registry setting up a university. Your account becomes its timetable administrator." },
  { href: "/signup", icon: Mail, title: "Accept an invite", body: "Your Registry sent you an invite link or token." },
];

export default function GetStarted() {
  return (
    <SitePage current="/get-started">
      <div className="mx-auto max-w-2xl px-5 pb-20 pt-16 sm:px-6">
        <h1 className="text-[36px] font-bold tracking-tight text-heading">How are you joining?</h1>
        <ul className="mt-8 divide-y divide-cardline overflow-hidden rounded-xl border border-cardline bg-card">
          {OPTIONS.map(({ href, icon: Icon, title, body }) => (
            <li key={href}>
              <Link href={href} className="group flex items-start gap-4 p-5 transition-colors hover:bg-page">
                <Icon size={20} aria-hidden className="mt-0.5 shrink-0 text-primary" />
                <span className="flex-1">
                  <span className="block text-[16px] font-bold text-heading">{title}</span>
                  <span className="mt-1 block text-[14px] leading-relaxed">{body}</span>
                </span>
                <ArrowRight size={18} aria-hidden className="mt-0.5 shrink-0 text-muted transition-transform group-hover:translate-x-1 motion-reduce:transform-none" />
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-5 text-[14px]">
          Already have an account? <Link href="/login" className="font-semibold text-primary hover:underline">Sign in</Link>
        </p>
      </div>
    </SitePage>
  );
}
