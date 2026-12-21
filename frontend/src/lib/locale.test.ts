import { describe, expect, it } from "vitest";

import { detectUiLanguage } from "./locale";

describe("detectUiLanguage", () => {
  it("uses the saved choice first", () => {
    expect(detectUiLanguage("sl", "en-US")).toBe("sl");
    expect(detectUiLanguage("en", "sl-SI")).toBe("en");
  });

  it("follows a Slovenian browser when nothing is saved", () => {
    expect(detectUiLanguage(null, "sl-SI")).toBe("sl");
    expect(detectUiLanguage(null, "sl")).toBe("sl");
  });

  it("is English otherwise, also for unknown saved values", () => {
    expect(detectUiLanguage(null, "de-DE")).toBe("en");
    expect(detectUiLanguage("fr", "de-DE")).toBe("en");
  });
});
