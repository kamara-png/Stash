import { describe, expect, it } from "vitest";

import { formatClock, formatPlaytime, relativeTime } from "./format";

describe("formatPlaytime", () => {
  it("shows a friendly label for under a minute", () => {
    expect(formatPlaytime(0)).toBe("Less than a minute");
    expect(formatPlaytime(59)).toBe("Less than a minute");
  });

  it("shows minutes when under an hour", () => {
    expect(formatPlaytime(60)).toBe("1m");
    expect(formatPlaytime(35 * 60)).toBe("35m");
  });

  it("shows hours and minutes", () => {
    expect(formatPlaytime(42 * 3600 + 15 * 60)).toBe("42h 15m");
    expect(formatPlaytime(42 * 3600)).toBe("42h");
  });
});

describe("formatClock", () => {
  it("formats a live session timer", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(3725)).toBe("1:02:05");
  });
});

describe("relativeTime", () => {
  const now = new Date("2026-12-10T12:00:00Z").getTime();

  it("handles missing dates", () => {
    expect(relativeTime(null, now)).toBe("Never");
  });

  it("uses fine-grained labels for recent times", () => {
    expect(relativeTime(now / 1000 - 30, now)).toBe("Just now");
    expect(relativeTime(now / 1000 - 5 * 60, now)).toBe("5m ago");
    expect(relativeTime(now / 1000 - 3 * 3600, now)).toBe("3h ago");
  });

  it("switches to calendar-style labels for older times", () => {
    expect(relativeTime(now / 1000 - 24 * 3600, now)).toBe("Yesterday");
    expect(relativeTime(now / 1000 - 3 * 24 * 3600, now)).toBe("3 days ago");
  });
});
