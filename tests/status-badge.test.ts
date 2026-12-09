/** Design System "Mini HRIS" v2.1 StatusBadge: the words, and icon + word on every badge. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  EmployeeStatusBadge,
  type EmployeeStatus,
  type LeaveStatus,
  LeaveStatusBadge,
  type PayrollStatus,
  PayrollStatusBadge,
  SettingStatusBadge,
  StatusBadge,
} from "@/components/status-badge";

const html = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);
const text = (markup: string) => markup.replace(/<[^>]*>/g, "");

describe("StatusBadge words", () => {
  it("leave: five words", () => {
    const words = (["DRAFT", "PENDING", "APPROVED", "REJECTED", "CANCELLED"] as LeaveStatus[]).map((status) =>
      text(html(createElement(LeaveStatusBadge, { status }))),
    );
    expect(words).toEqual(["ฉบับร่าง", "รออนุมัติ", "อนุมัติแล้ว", "ไม่อนุมัติ", "ยกเลิกแล้ว"]);
  });

  it("payroll run: four words", () => {
    const words = (["DRAFT", "CALCULATED", "APPROVED", "LOCKED"] as PayrollStatus[]).map((status) =>
      text(html(createElement(PayrollStatusBadge, { status }))),
    );
    expect(words).toEqual(["ฉบับร่าง", "รออนุมัติ", "อนุมัติแล้ว", "ปิดรอบแล้ว"]);
  });

  it("employee: two words", () => {
    const words = (["ACTIVE", "ENDED"] as EmployeeStatus[]).map((status) =>
      text(html(createElement(EmployeeStatusBadge, { status }))),
    );
    expect(words).toEqual(["ทำงานอยู่", "พ้นสภาพแล้ว"]);
  });

  it("settings: two words", () => {
    expect([true, false].map((active) => text(html(createElement(SettingStatusBadge, { active }))))).toEqual([
      "ใช้งาน",
      "ปิดใช้งาน",
    ]);
  });
});

describe("StatusBadge look", () => {
  it("a closed payroll run is cobalt-tint with the padlock", () => {
    const markup = html(createElement(PayrollStatusBadge, { status: "LOCKED" }));
    expect(markup).toContain("bg-cobalt-tint");
    expect(markup).toContain("text-cobalt");
    // The padlock path from icons.tsx.
    expect(markup).toContain("M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4");
  });

  it("every badge pairs an icon with its word", () => {
    const badges = [
      ...(["DRAFT", "PENDING", "APPROVED", "REJECTED", "CANCELLED"] as LeaveStatus[]).map((status) =>
        createElement(LeaveStatusBadge, { status }),
      ),
      ...(["DRAFT", "CALCULATED", "APPROVED", "LOCKED"] as PayrollStatus[]).map((status) =>
        createElement(PayrollStatusBadge, { status }),
      ),
      createElement(EmployeeStatusBadge, { status: "ACTIVE" }),
      createElement(EmployeeStatusBadge, { status: "ENDED" }),
      createElement(SettingStatusBadge, { active: true }),
      createElement(SettingStatusBadge, { active: false }),
    ];
    for (const badge of badges) {
      const markup = html(badge);
      expect(markup).toContain("<svg");
      expect(text(markup).length).toBeGreaterThan(0);
    }
  });

  it("the same word looks the same wherever it appears", () => {
    // "รออนุมัติ" is a leave request and a calculated payroll run; "อนุมัติแล้ว" likewise.
    const leave = html(createElement(LeaveStatusBadge, { status: "PENDING" })).replace(/ data-status="[^"]*"/, "");
    const payroll = html(createElement(PayrollStatusBadge, { status: "CALCULATED" })).replace(/ data-status="[^"]*"/, "");
    expect(leave).toBe(payroll);
    const approvedLeave = html(createElement(LeaveStatusBadge, { status: "APPROVED" })).replace(/ data-status="[^"]*"/, "");
    const approvedPayroll = html(createElement(PayrollStatusBadge, { status: "APPROVED" })).replace(/ data-status="[^"]*"/, "");
    expect(approvedLeave).toBe(approvedPayroll);
  });

  it("StatusBadge renders what it is given", () => {
    expect(text(html(createElement(StatusBadge, { label: "ตัวอย่าง", icon: "check", tone: "bg-surface" })))).toBe("ตัวอย่าง");
  });
});
