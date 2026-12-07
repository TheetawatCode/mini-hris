export type LeaveRuleCode =
  | "END_BEFORE_START"
  | "BAD_HALF"
  | "TOO_LONG"
  | "NO_WORKING_DAYS"
  | "INSUFFICIENT_BALANCE"
  | "OVERLAP"
  | "NOT_YET_ELIGIBLE"
  | "INVALID_STATUS";

/** A leave rule was broken. `message` is Thai and shown to the user next to `field`. */
export class LeaveRuleError extends Error {
  constructor(
    readonly code: LeaveRuleCode,
    message: string,
    readonly field: "startDate" | "endDate" | "startHalf" | "endHalf" | "leaveTypeId" | "status",
  ) {
    super(message);
    this.name = "LeaveRuleError";
  }
}
