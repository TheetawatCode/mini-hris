"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { Role } from "@/server/db/generated/enums";
import { Icon } from "./icons";
import { currentHref, navigationFor, pageTitle } from "./navigation";

const ROLE_LABEL: Record<Role, string> = { EMPLOYEE: "พนักงาน", MANAGER: "หัวหน้า", HR: "HR" };

type NavProps = {
  role: Role;
  pathname: string;
  /** Icons only between 768px and 1023px; labels stay available to screen readers. */
  collapsible: boolean;
  onNavigate?: () => void;
};

function Nav({ role, pathname, collapsible, onNavigate }: NavProps) {
  const label = collapsible ? "md:max-lg:sr-only" : "";
  const row = `flex min-h-(--hit-min) items-center gap-(--space-3) rounded-sm px-(--space-3) text-body ${
    collapsible ? "md:max-lg:justify-center md:max-lg:px-0" : ""
  }`;

  const sections = navigationFor(role);
  const active = currentHref(
    sections.flatMap((section) => section.items),
    pathname,
  );

  return (
    <nav aria-label="เมนูหลัก" className="space-y-(--space-6) px-(--space-3) py-(--space-4)">
      {sections.map((section) => (
        <div key={section.title}>
          <p
            className={`px-(--space-3) text-caption text-on-navy-muted ${
              collapsible ? "md:max-lg:px-0 md:max-lg:text-center" : ""
            }`}
          >
            {/* "เมนูพนักงาน" does not fit in 72px. */}
            <span className={section.title === "HR" ? "" : label}>{section.title}</span>
          </p>
          <ul className="mt-(--space-1) space-y-(--space-1)">
            {section.items.map((item) => {
              const current = item.href === active;
              return (
                <li key={item.href}>
                  {item.ready ? (
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      title={item.label}
                      aria-current={current ? "page" : undefined}
                      className={`${row} ${current ? "bg-navy-raised font-medium text-on-navy" : "text-on-navy-muted hover:bg-navy-raised hover:text-on-navy"}`}
                    >
                      <Icon name={item.icon} />
                      <span className={label}>{item.label}</span>
                    </Link>
                  ) : (
                    <span aria-disabled="true" title={`${item.label} (เร็ว ๆ นี้)`} className={`${row} text-on-navy-muted opacity-70`}>
                      <Icon name={item.icon} />
                      <span className={label}>
                        {item.label} <span className="text-caption">· เร็ว ๆ นี้</span>
                      </span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Brand({ collapsible }: { collapsible: boolean }) {
  return (
    <p className="flex h-(--topbar-height) shrink-0 items-center justify-center px-(--space-6) text-title text-on-navy">
      {collapsible ? (
        <>
          <span className="md:max-lg:hidden">Mini HRIS</span>
          <span className="hidden md:max-lg:inline">HR</span>
        </>
      ) : (
        "Mini HRIS"
      )}
    </p>
  );
}

function UserMenu({ name, role, logout }: { name: string; role: Role; logout: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="relative"
      onBlur={(event) => {
        if (event.relatedTarget && !root.current?.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls="user-menu"
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-(--hit-min) items-center gap-(--space-2) rounded-sm px-(--space-2) text-body-sm font-medium"
      >
        <span aria-hidden="true" className="grid size-8 place-items-center rounded-pill bg-cobalt-tint text-cobalt">
          {Array.from(name)[0]}
        </span>
        <span className="max-sm:sr-only">{name}</span>
        <Icon name="chevron" className="size-4" />
      </button>
      <div
        id="user-menu"
        hidden={!open}
        className="absolute right-0 z-20 mt-(--space-1) w-60 rounded-md border border-hairline bg-canvas p-(--space-2) shadow-overlay"
      >
        <p className="px-(--space-2) text-body-sm font-medium">{name}</p>
        <p className="px-(--space-2) text-caption text-ink-muted">บทบาท: {ROLE_LABEL[role]}</p>
        <form action={logout} className="mt-(--space-2) border-t border-hairline pt-(--space-2)">
          <button type="submit" className="min-h-(--hit-min) w-full rounded-sm px-(--space-2) text-left text-body hover:bg-surface">
            ออกจากระบบ
          </button>
        </form>
      </div>
    </div>
  );
}

type Props = {
  name: string;
  role: Role;
  logout: () => Promise<void>;
  /** The simulated business day, already in Buddhist Era (SPEC A7). Null outside demo mode. */
  demoDate: string | null;
  children: React.ReactNode;
};

/** Small, always visible: the app's "today" is not the real date. Icon + words, not colour alone. */
function DemoDateBadge({ date }: { date: string }) {
  return (
    <p
      data-testid="demo-date"
      title={`ระบบสาธิต · วันที่จำลอง ${date}`}
      className="inline-flex shrink-0 items-center gap-(--space-1) whitespace-nowrap rounded-pill bg-warning-tint px-(--space-2) text-caption text-warning"
    >
      <Icon name="calendar" className="size-3.5" />
      <span className="max-sm:sr-only">ระบบสาธิต · วันที่จำลอง </span>
      {date}
    </p>
  );
}

export function AppShell({ name, role, logout, demoDate, children }: Props) {
  const pathname = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const closeDrawer = () => drawer.current?.close();

  // Close the drawer if the window grows past the breakpoint while it is open.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 768px)");
    const onChange = () => wide.matches && drawer.current?.close();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, []);

  return (
    <div className="min-h-dvh bg-surface print:min-h-0 print:bg-canvas">
      <a
        href="#main"
        className="print:hidden sr-only focus:not-sr-only focus:fixed focus:left-(--space-2) focus:top-(--space-2) focus:z-30 focus:rounded-sm focus:bg-canvas focus:px-(--space-4) focus:py-(--space-2)"
      >
        ข้ามไปยังเนื้อหา
      </a>

      <aside
        data-ground="navy"
        className="fixed inset-y-0 left-0 z-10 flex w-(--sidebar-collapsed) flex-col overflow-y-auto bg-navy max-md:hidden lg:w-(--sidebar-width) print:hidden"
      >
        <Brand collapsible />
        <Nav role={role} pathname={pathname} collapsible />
      </aside>

      {/* Below 768px. A modal <dialog> traps focus, closes on Esc and restores focus. */}
      <dialog
        ref={drawer}
        aria-label="เมนู"
        data-ground="navy"
        onClick={(event) => event.target === event.currentTarget && closeDrawer()}
        className="m-0 h-dvh max-h-dvh w-(--sidebar-width) overflow-y-auto bg-navy backdrop:bg-navy/50"
      >
        <div className="flex min-h-full flex-col">
          <div className="flex items-center justify-between pr-(--space-2)">
            <Brand collapsible={false} />
            <button
              type="button"
              onClick={closeDrawer}
              aria-label="ปิดเมนู"
              className="grid size-(--hit-min) place-items-center rounded-sm text-on-navy"
            >
              <Icon name="close" />
            </button>
          </div>
          <Nav role={role} pathname={pathname} collapsible={false} onNavigate={closeDrawer} />
        </div>
      </dialog>

      {/* Printing (a payslip, A4): no sidebar, top bar or page padding; the page prints only its content. */}
      <div className="md:pl-(--sidebar-collapsed) lg:pl-(--sidebar-width) print:pl-0">
        <header className="print:hidden sticky top-0 z-[5] flex h-(--topbar-height) items-center gap-(--space-2) border-b border-hairline bg-canvas px-(--space-4) md:px-(--space-6)">
          <button
            type="button"
            onClick={() => drawer.current?.showModal()}
            aria-label="เปิดเมนู"
            className="grid size-(--hit-min) place-items-center rounded-sm md:hidden"
          >
            <Icon name="menu" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-title">{pageTitle(pathname)}</h1>
          {demoDate && <DemoDateBadge date={demoDate} />}
          <UserMenu key={pathname} name={name} role={role} logout={logout} />
        </header>
        <main id="main" tabIndex={-1} className="mx-auto max-w-(--content-max) p-(--space-4) md:p-(--space-6) print:max-w-none print:p-0">
          {children}
          <p className="mt-(--space-8) text-body-sm text-ink-muted print:hidden">
            ระบบสาธิต ใช้ข้อมูลสมมติ ไม่ใช่คำแนะนำทางภาษีหรือกฎหมาย
          </p>
        </main>
      </div>
    </div>
  );
}
