import {
  LayoutDashboard, Database, GitFork, CalendarCheck, Zap, PencilRuler,
  Send, Users, ScrollText, Bell, Download, Settings, Home, CalendarDays,
  DoorOpen, Building2, SlidersHorizontal, LogOut, Search, Menu,
} from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { cn } from "@/lib/cn";
import { signOut } from "@/app/actions/auth";

export type Role = "registry" | "lecturer" | "student" | "superadmin" | "hod";

type Item = { href: string; label: string; icon: React.ElementType };
type Group = { label?: string; items: Item[] };

const NAV: Record<Role, Group[]> = {
  registry: [
    { items: [{ href: "/registry", label: "Dashboard", icon: LayoutDashboard }] },
    {
      label: "Prepare",
      items: [
        { href: "/registry/master", label: "Master data", icon: Database },
        { href: "/registry/availability", label: "Availability", icon: CalendarCheck },
        { href: "/registry/electives", label: "Elective overlap", icon: GitFork },
      ],
    },
    {
      label: "Build",
      items: [
        { href: "/registry/generate", label: "Generate", icon: Zap },
        { href: "/registry/editor", label: "Editor", icon: PencilRuler },
        { href: "/registry/publish", label: "Review and publish", icon: Send },
      ],
    },
    {
      label: "Share",
      items: [
        { href: "/registry/timetable", label: "Timetable", icon: CalendarDays },
        { href: "/registry/exports", label: "Exports", icon: Download },
        { href: "/registry/notifications", label: "Notifications", icon: Bell },
      ],
    },
    {
      label: "Manage",
      items: [
        { href: "/registry/members", label: "Members and access", icon: Users },
        { href: "/registry/audit", label: "Audit log", icon: ScrollText },
        { href: "/registry/settings", label: "Settings", icon: Settings },
      ],
    },
  ],
  lecturer: [
    {
      items: [
        { href: "/lecturer", label: "Home", icon: Home },
        { href: "/lecturer/timetable", label: "My timetable", icon: CalendarDays },
        { href: "/lecturer/availability", label: "Availability", icon: CalendarCheck },
        { href: "/rooms", label: "By location", icon: DoorOpen },
        { href: "/lecturer/notifications", label: "Notifications", icon: Bell },
        { href: "/lecturer/settings", label: "Settings", icon: Settings },
      ],
    },
  ],
  student: [
    {
      items: [
        { href: "/student", label: "Home", icon: Home },
        { href: "/student/timetable", label: "My timetable", icon: CalendarDays },
        { href: "/rooms", label: "By location", icon: DoorOpen },
        { href: "/student/notifications", label: "Notifications", icon: Bell },
        { href: "/student/settings", label: "Settings", icon: Settings },
      ],
    },
  ],
  hod: [
    {
      items: [
        { href: "/hod", label: "Department", icon: LayoutDashboard },
        { href: "/hod/timetable", label: "Timetables", icon: CalendarDays },
        { href: "/rooms", label: "By location", icon: DoorOpen },
        { href: "/hod/availability", label: "Availability", icon: CalendarCheck },
        { href: "/hod/notifications", label: "Notifications", icon: Bell },
      ],
    },
  ],
  superadmin: [
    {
      items: [
        { href: "/admin", label: "Institutions", icon: Building2 },
        { href: "/admin/settings", label: "Platform settings", icon: SlidersHorizontal },
        { href: "/admin/audit", label: "Audit log", icon: ScrollText },
      ],
    },
  ],
};

const PORTAL: Record<Role, string> = {
  registry: "Registry",
  lecturer: "Lecturer",
  student: "Student",
  hod: "Head of department",
  superadmin: "Platform admin",
};

function NavList({ role, active }: { role: Role; active: string }) {
  return (
    <>
      {NAV[role].map((g, i) => (
        <div key={g.label ?? i} className="mb-4">
          {g.label && <p className="px-3 pb-1 text-[11px] font-semibold text-white/45">{g.label}</p>}
          {g.items.map(({ href, label, icon: Icon }) => {
            const on = href === active;
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors",
                  on
                    ? "bg-white/10 font-semibold text-white before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-primary"
                    : "text-white/70 hover:bg-white/5 hover:text-white",
                )}
              >
                <Icon size={16} strokeWidth={2} aria-hidden />
                {label}
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );
}

function SignOut() {
  return (
    <form action={signOut} className="border-t border-white/10 p-3">
      <button type="submit" className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-white/70 hover:bg-white/10 hover:text-white">
        <LogOut size={16} aria-hidden />
        Sign out
      </button>
    </form>
  );
}

export function Shell({
  role,
  active,
  title,
  children,
}: {
  role: Role;
  active: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh bg-page">
      <aside className="on-dark fixed inset-y-0 left-0 hidden w-[232px] flex-col bg-sidebar md:flex">
        <div className="flex h-14 items-center border-b border-white/10 px-5">
          <Logo dark />
        </div>
        <nav aria-label={`${PORTAL[role]} portal`} className="flex-1 overflow-y-auto px-3 pt-4">
          <NavList role={role} active={active} />
        </nav>
        <SignOut />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col md:pl-[232px]">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-cardline bg-card px-4 md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <details className="group md:hidden">
              <summary aria-label="Menu" className="grid h-9 w-9 list-none place-items-center rounded-lg border border-rule text-heading [&::-webkit-details-marker]:hidden">
                <Menu size={18} aria-hidden />
              </summary>
              <div className="on-dark fixed inset-x-0 bottom-0 top-14 flex flex-col overflow-y-auto bg-sidebar">
                <nav aria-label="Menu" className="flex-1 px-3 pt-4">
                  <NavList role={role} active={active} />
                </nav>
                <SignOut />
              </div>
            </details>
            <p className="truncate text-[13px] font-semibold text-heading">
              {title ?? `${PORTAL[role]} portal`}
            </p>
          </div>
          {role !== "superadmin" && (
            <Link href="/rooms" className="flex shrink-0 items-center gap-1.5 rounded-lg border border-cardline px-2.5 py-1.5 text-[13px] text-body hover:text-heading">
              <Search size={14} aria-hidden /> Find a class or room
            </Link>
          )}
        </header>
        <main className="flex-1 px-4 py-5 md:px-8 md:py-7">{children}</main>
        {/* Students and lecturers mostly check on phones, so their main pages stay one tap away. */}
        {(role === "student" || role === "lecturer" || role === "hod") && (
          <nav aria-label="Quick links" className="sticky bottom-0 z-10 flex border-t border-cardline bg-card pb-[env(safe-area-inset-bottom,0px)] md:hidden">
            {NAV[role][0].items.slice(0, 5).map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                aria-current={href === active ? "page" : undefined}
                className={cn("flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px]", href === active ? "font-semibold text-primary" : "text-muted")}
              >
                <Icon size={18} aria-hidden />
                <span className="max-w-full truncate">{label}</span>
              </Link>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
