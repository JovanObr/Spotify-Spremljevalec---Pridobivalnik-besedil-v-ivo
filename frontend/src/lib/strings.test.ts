import { describe, expect, it } from "vitest";

import { en } from "./strings";
import { plural, sl } from "./strings.sl";

/** Every key path in an object of texts, e.g. "library.songs". */
function keys(value: unknown, prefix = ""): string[] {
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => keys(child, prefix ? `${prefix}.${key}` : key));
  }
  return [prefix];
}

describe("Slovenian texts", () => {
  it("have exactly the same keys as the English ones", () => {
    expect(keys(sl).sort()).toEqual(keys(en).sort());
  });

  it("fill in every text (no empty strings)", () => {
    const empty = keys(sl).filter((path) => {
      const value = path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], sl);
      return value === "";
    });
    expect(empty).toEqual([]);
  });

  it("use the right one of the four plural forms", () => {
    const songs = (count: number) => plural(count, "pesem", "pesmi (2)", "pesmi (3-4)", "pesmi (5+)");
    expect(songs(1)).toBe("1 pesem");
    expect(songs(2)).toBe("2 pesmi (2)");
    expect(songs(3)).toBe("3 pesmi (3-4)");
    expect(songs(4)).toBe("4 pesmi (3-4)");
    expect(songs(5)).toBe("5 pesmi (5+)");
    expect(songs(0)).toBe("0 pesmi (5+)");
    expect(songs(11)).toBe("11 pesmi (5+)");
    expect(songs(101)).toBe("101 pesem");
    expect(songs(102)).toBe("102 pesmi (2)");
    expect(songs(104)).toBe("104 pesmi (3-4)");
  });

  it("word plays and time naturally", () => {
    expect(sl.listening.playsCount(1)).toBe("1 predvajanje");
    expect(sl.listening.playsCount(2)).toBe("2 predvajanji");
    expect(sl.listening.playsCount(7)).toBe("7 predvajanj");
    expect(sl.time.minutesAgo(1)).toBe("pred 1 minuto");
    expect(sl.time.daysAgo(3)).toBe("pred 3 dnevi");
  });

  it("show lyric timing with a decimal comma", () => {
    expect(sl.lyricsTiming.value(0)).toBe("Usklajeno");
    expect(sl.lyricsTiming.value(500)).toBe("0,5 s prej");
    expect(sl.lyricsTiming.value(-1250)).toBe("1,25 s pozneje");
  });
});

describe("English texts", () => {
  it("show lyric timing", () => {
    expect(en.lyricsTiming.value(0)).toBe("On time");
    expect(en.lyricsTiming.value(250)).toBe("0.25 s earlier");
    expect(en.lyricsTiming.value(-1000)).toBe("1 s later");
    expect(en.lyricsTiming.value(1500)).toBe("1.5 s earlier");
  });
});
