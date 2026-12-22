import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_APPEARANCE,
  NEUTRAL_PALETTE,
  adjustPalette,
  appearanceStore,
  applyAppearance,
  cssUrl,
  mute,
  parseAppearance,
  resetAppearance,
  setAppearance,
} from "./appearance";

const palette = {
  background: "hsl(200 50% 16%)",
  backgroundDeep: "hsl(200 40% 8%)",
  accent: "hsl(200 80% 80%)",
};

describe("appearance", () => {
  afterEach(() => {
    resetAppearance();
    window.localStorage.clear();
  });

  it("falls back to the defaults for missing or broken data", () => {
    expect(parseAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance("not json")).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance("[1,2]")).toEqual(DEFAULT_APPEARANCE);
  });

  it("keeps valid choices and replaces invalid ones", () => {
    const parsed = parseAppearance(
      JSON.stringify({ background: "cover", lyricsFont: "comic", intensity: 500, albumColors: "yes" }),
    );
    expect(parsed.background).toBe("cover");
    expect(parsed.lyricsFont).toBe("app");
    expect(parsed.intensity).toBe(100);
    expect(parsed.albumColors).toBe(true);
  });

  it("stores only changes from the defaults", () => {
    setAppearance({ highlight: "glow" });
    expect(JSON.parse(window.localStorage.getItem("sc.appearance")!).highlight).toBe("glow");
    resetAppearance();
    expect(window.localStorage.getItem("sc.appearance")).toBeNull();
    expect(appearanceStore.get()).toEqual(DEFAULT_APPEARANCE);
  });

  it("mutes saturation by the intensity and leaves lightness alone", () => {
    expect(mute("hsl(200 80% 80%)", 0.5)).toBe("hsl(200 40% 80%)");
    expect(mute("#123456", 0.5)).toBe("#123456");

    const muted = adjustPalette(palette, { ...DEFAULT_APPEARANCE, intensity: 50 });
    expect(muted.accent).toBe("hsl(200 40% 80%)");
    expect(muted.background).toBe("hsl(200 25% 16%)");
    expect(adjustPalette(palette, DEFAULT_APPEARANCE)).toBe(palette);
  });

  it("uses neutral colors when album colors are off", () => {
    expect(adjustPalette(palette, { ...DEFAULT_APPEARANCE, albumColors: false })).toBe(NEUTRAL_PALETTE);
  });

  it("puts the choices on the root element", () => {
    const root = document.createElement("html");
    applyAppearance({ ...DEFAULT_APPEARANCE, background: "moving", lyricsSize: "large", highlight: "glow" }, root);
    expect(root.dataset.background).toBe("moving");
    expect(root.dataset.lyricsHighlight).toBe("glow");
    expect(root.style.getPropertyValue("--lyrics-scale")).toBe("1.18");

    applyAppearance({ ...DEFAULT_APPEARANCE, albumColors: false }, root);
    expect(root.style.getPropertyValue("--cover-saturation")).toBe("0");
  });

  it("only turns web addresses into CSS urls, escaping quotes", () => {
    expect(cssUrl("https://i.scdn.co/image/abc")).toBe('url("https://i.scdn.co/image/abc")');
    expect(cssUrl('https://x.test/a")b')).toBe('url("https://x.test/a%22)b")');
    expect(cssUrl("javascript:alert(1)")).toBe("none");
    expect(cssUrl(null)).toBe("none");
  });
});
