import type { Role } from "@/server/db/generated/enums";
import type { IconName } from "./icons";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  /** Omitted: every role. */
  roles?: Role[];
  /** The page exists. Items without it are shown as "coming soon" and are not links. */
  ready?: boolean;
};

/** Menu only. Pages and services check permissions themselves (CLAUDE.md rule 3). */
const SECTIONS: { title: string; roles?: Role[]; items: NavItem[] }[] = [
  {
    title: "เมนูพนักงาน",
    items: [
      { href: "/", label: "หน้าแรก", icon: "home", ready: true },
      { href: "/leave", label: "ใบลาของฉัน", icon: "leave", ready: true },
      { href: "/leave/approvals", label: "อนุมัติใบลา", icon: "approve", roles: ["MANAGER", "HR"], ready: true },
      { href: "/calendar", label: "ปฏิทินทีม", icon: "calendar", ready: true },
      { href: "/payslips", label: "สลิปเงินเดือน", icon: "payslip", ready: true },
    ],
  },
  {
    title: "HR",
    roles: ["HR"],
    items: [
      { href: "/hr/employees", label: "พนักงาน", icon: "employees", ready: true },
      { href: "/hr/payroll", label: "รอบเงินเดือน", icon: "payroll", ready: true },
      { href: "/hr/settings", label: "ตั้งค่า", icon: "settings" },
      { href: "/hr/audit", label: "ประวัติรายการ", icon: "audit", ready: true },
    ],
  },
];

export function navigationFor(role: Role) {
  const allowed = (roles?: Role[]) => !roles || roles.includes(role);
  return SECTIONS.filter((section) => allowed(section.roles)).map((section) => ({
    title: section.title,
    items: section.items.filter((item) => allowed(item.roles)),
  }));
}

export function pageTitle(pathname: string): string {
  if (pathname === "/") return "หน้าแรก";
  if (pathname === "/leave") return "ใบลาของฉัน";
  if (pathname === "/leave/new") return "ยื่นใบลา";
  if (pathname === "/leave/approvals") return "อนุมัติใบลา";
  if (pathname === "/hr/employees") return "พนักงาน";
  if (pathname === "/hr/employees/new") return "เพิ่มพนักงาน";
  if (pathname.startsWith("/hr/employees/")) return "ข้อมูลพนักงาน";
  if (pathname === "/payslips") return "สลิปเงินเดือน";
  if (pathname.startsWith("/payslips/")) return "สลิปเงินเดือน";
  if (pathname === "/hr/payroll") return "รอบเงินเดือน";
  if (pathname.startsWith("/hr/payroll/")) return "รายละเอียดรอบเงินเดือน";
  if (pathname === "/calendar") return "ปฏิทินทีม";
  if (pathname === "/hr/audit") return "ประวัติรายการ";
  return "Mini HRIS";
}

/** The menu item for `pathname`: the longest href that matches, so /leave/approvals is not also /leave. */
export function currentHref(items: NavItem[], pathname: string): string | null {
  const matches = items.filter((item) =>
    item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}
