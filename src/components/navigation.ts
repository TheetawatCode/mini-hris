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
      { href: "/leave", label: "ใบลาของฉัน", icon: "leave" },
      { href: "/leave/approvals", label: "อนุมัติใบลา", icon: "approve", roles: ["MANAGER", "HR"] },
      { href: "/calendar", label: "ปฏิทินทีม", icon: "calendar" },
      { href: "/payslips", label: "สลิปเงินเดือน", icon: "payslip" },
    ],
  },
  {
    title: "HR",
    roles: ["HR"],
    items: [
      { href: "/hr/employees", label: "พนักงาน", icon: "employees", ready: true },
      { href: "/hr/payroll", label: "รอบเงินเดือน", icon: "payroll" },
      { href: "/hr/settings", label: "ตั้งค่า", icon: "settings" },
      { href: "/hr/audit", label: "ประวัติรายการ", icon: "audit" },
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
  if (pathname === "/hr/employees") return "พนักงาน";
  if (pathname === "/hr/employees/new") return "เพิ่มพนักงาน";
  if (pathname.startsWith("/hr/employees/")) return "ข้อมูลพนักงาน";
  return "Mini HRIS";
}
