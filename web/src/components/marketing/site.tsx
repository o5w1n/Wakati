import Link from "next/link";
import { Menu } from "lucide-react";
import { Logo } from "@/components/brand";
import { cn } from "@/lib/cn";

const LINKS = [
  ["/features", "Features"],
  ["/for-institutions", "For institutions"],
  ["/about", "About"],
] as const;

export const ctaCls =
  "btn-press inline-flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-white hover:bg-primary-hover";
export const quietCls =
  "btn-press inline-flex h-11 items-center justify-center rounded-lg border border-rule bg-card px-5 text-sm font-semibold text-heading hover:bg-page";

function Header({ current }: { current: string }) {
  const link = (href: string, label: string) => (
    <Link
      key={href}
      href={href}
      aria-current={current === href ? "page" : undefined}
      className={cn("rounded py-1 transition-colors hover:text-heading", current === href ? "font-semibold text-heading" : "text-body")}
    >
      {label}
    </Link>
  );
  return (
    <header className="sticky top-0 z-30 border-b border-cardline bg-page/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-6">
        <Logo />
        <nav className="hidden items-center gap-7 text-sm md:flex" aria-label="Primary">
          {LINKS.map(([h, l]) => link(h, l))}
        </nav>
        <div className="flex items-center gap-4">
          <Link href="/login" className="hidden text-sm font-medium text-body hover:text-heading sm:inline">
            Sign in
          </Link>
          <Link href="/get-started" className="btn-press inline-flex h-9 items-center rounded-lg bg-sidebar px-4 text-[13px] font-semibold text-white hover:opacity-90">
            Get started
          </Link>
          <details className="relative md:hidden">
            <summary aria-label="Menu" className="grid h-9 w-9 list-none place-items-center rounded-lg border border-rule text-heading [&::-webkit-details-marker]:hidden">
              <Menu size={18} aria-hidden />
            </summary>
            <nav aria-label="Menu" className="absolute right-0 mt-2 flex w-52 flex-col gap-2 rounded-xl border border-cardline bg-card p-4 text-sm shadow-lg">
              {LINKS.map(([h, l]) => link(h, l))}
              {link("/login", "Sign in")}
            </nav>
          </details>
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="border-t border-cardline bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-8 text-[13px] sm:px-6 md:flex-row md:items-center md:justify-between">
        <div>
          <Logo />
          <p className="mt-2 text-muted">Lecture timetabling for universities.</p>
        </div>
        <nav className="flex flex-wrap gap-x-6 gap-y-2 text-body" aria-label="Footer">
          {[...LINKS, ["/login", "Sign in"] as const, ["/join", "Join with a code"] as const].map(([h, l]) => (
            <Link key={h} href={h} className="hover:text-heading">
              {l}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}

export function SitePage({ current = "", children }: { current?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-svh bg-page">
      <Header current={current} />
      <main>{children}</main>
      <Footer />
    </div>
  );
}

export function ClosingCta({ title, body }: { title: string; body: string }) {
  return (
    <section className="on-dark bg-sidebar">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-16 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="max-w-xl">
          <h2 className="text-3xl font-bold tracking-tight text-white">{title}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-white/75">{body}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <Link href="/create-institution" className={ctaCls}>
            Create your institution
          </Link>
          <Link href="/join" className="btn-press inline-flex h-11 items-center rounded-lg border border-white/30 px-5 text-sm font-semibold text-white hover:bg-white/10">
            Join with a code
          </Link>
        </div>
      </div>
    </section>
  );
}

export function Section({
  title,
  lead,
  tinted,
  children,
}: {
  title: string;
  lead?: string;
  tinted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(tinted && "border-y border-cardline bg-card")}>
      <div className="reveal mx-auto max-w-6xl px-5 py-16 sm:px-6 md:py-20">
        <h2 className="max-w-2xl text-[28px] font-bold leading-tight tracking-tight text-heading md:text-[34px]">{title}</h2>
        {lead && <p className="mt-3 max-w-2xl text-[15px] leading-relaxed">{lead}</p>}
        <div className="mt-9">{children}</div>
      </div>
    </section>
  );
}
