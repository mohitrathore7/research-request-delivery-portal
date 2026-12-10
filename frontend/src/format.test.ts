import { describe, expect, it } from "vitest";
import { humanize, isOverdue, stageIndex } from "./format";

describe("format helpers", () => {
  it("maps statuses to workflow stages", () => {
    expect(stageIndex("SUBMITTED")).toBe(0);
    expect(stageIndex("DELIVERED")).toBe(3);
    expect(stageIndex("CANCELLED")).toBe(-1);
  });

  it("humanizes enum values", () => {
    expect(humanize("IN_PROGRESS")).toBe("In progress");
    expect(humanize("market_analysis")).toBe("Market analysis");
  });

  it("flags overdue open work only", () => {
    const today = new Date("2026-06-10T12:00:00");
    expect(isOverdue("2026-06-09", "IN_PROGRESS", today)).toBe(true);
    expect(isOverdue("2026-06-10", "IN_PROGRESS", today)).toBe(false);
    expect(isOverdue("2026-06-01", "DELIVERED", today)).toBe(false);
    expect(isOverdue(null, "TRIAGED", today)).toBe(false);
  });
});
