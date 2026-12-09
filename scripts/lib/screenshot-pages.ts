/** The pages `pnpm screenshots` captures, in README order. File names are English (docs/screenshots/). */
export type Role = "พนักงาน" | "หัวหน้า" | "HR";
export type Shot = {
  /** File name without size suffix, e.g. "login" → login-desktop.png */
  name: string;
  role: Role | null;
  /** A path, or "payslip": the first row of /payslips. */
  path: string;
  mobile: boolean;
  /** Waits for this text so the shot is not taken mid-load. */
  ready: string;
};

export const DESKTOP = { width: 1280, height: 800 } as const;
export const MOBILE = { width: 390, height: 844 } as const;

export const SHOTS: Shot[] = [
  { name: "login", role: null, path: "/login", mobile: true, ready: "เข้าสู่ระบบ" },
  { name: "dashboard-hr", role: "HR", path: "/", mobile: true, ready: "หน้าแรก" },
  { name: "leave-form", role: "พนักงาน", path: "/leave/new", mobile: true, ready: "ยื่นใบลา" },
  { name: "leave-approvals", role: "หัวหน้า", path: "/leave/approvals", mobile: false, ready: "อนุมัติใบลา" },
  { name: "team-calendar", role: "พนักงาน", path: "/calendar", mobile: false, ready: "ปฏิทินทีม" },
  { name: "payroll-runs", role: "HR", path: "/hr/payroll", mobile: false, ready: "รอบเงินเดือน" },
  { name: "payslip", role: "พนักงาน", path: "payslip", mobile: true, ready: "สลิป" },
  { name: "settings", role: "HR", path: "/hr/settings", mobile: false, ready: "ตั้งค่า" },
  { name: "audit-log", role: "HR", path: "/hr/audit", mobile: false, ready: "ประวัติรายการ" },
];

export type Size = "desktop" | "mobile";
export const fileName = (shot: Shot, size: Size) => `${shot.name}-${size}.png`;

export function filesFor(shots: Shot[]): string[] {
  return shots.flatMap((shot) => [fileName(shot, "desktop"), ...(shot.mobile ? [fileName(shot, "mobile")] : [])]);
}
