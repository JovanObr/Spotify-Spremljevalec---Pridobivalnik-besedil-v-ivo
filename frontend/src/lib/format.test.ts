import { describe, expect, it } from "vitest";

import { findActiveLine, formatDuration, formatTotalDuration, timeAgo } from "./format";

describe("formatDuration", () => {
  it("formats minutes and seconds, and hours when needed", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(214_000)).toBe("3:34");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
  });

  it("shows a placeholder for unknown lengths", () => {
    expect(formatDuration(null)).toBe("--:--");
    expect(formatDuration(undefined)).toBe("--:--");
  });
});

describe("findActiveLine", () => {
  const lines = [{ time_ms: 1000 }, { time_ms: 5000 }, { time_ms: 9000 }];

  it("is -1 before the first line", () => {
    expect(findActiveLine(lines, 999)).toBe(-1);
  });

  it("is the last line whose time has passed", () => {
    expect(findActiveLine(lines, 1000)).toBe(0);
    expect(findActiveLine(lines, 8999)).toBe(1);
    expect(findActiveLine(lines, 60_000)).toBe(2);
  });

  it("handles no lines", () => {
    expect(findActiveLine([], 5000)).toBe(-1);
  });
});

describe("formatTotalDuration", () => {
  it("uses minutes, then hours and minutes", () => {
    expect(formatTotalDuration(42 * 60_000)).toBe("42 min");
    expect(formatTotalDuration(72 * 60_000)).toBe("1 h 12 min");
    expect(formatTotalDuration(120 * 60_000)).toBe("2 h");
  });
});

describe("timeAgo (English interface)", () => {
  const now = 1_000_000_000_000;
  const ago = (seconds: number) => timeAgo(now / 1000 - seconds, now);

  it("says just now for the last few seconds", () => {
    expect(ago(10)).toBe("just now");
  });

  it("uses the largest whole unit", () => {
    expect(ago(60)).toBe("a minute ago");
    expect(ago(5 * 60)).toBe("5 minutes ago");
    expect(ago(3 * 3600)).toBe("3 hours ago");
    expect(ago(2 * 86400)).toBe("2 days ago");
  });
});
