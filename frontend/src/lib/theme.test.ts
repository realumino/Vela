import { describe, expect, it } from "vitest";
import { normalizeTheme, nextTheme, themeToggleLabel } from "./theme";

describe("theme", () => {
  it("normalizes stored values, defaulting to light", () => {
    expect(normalizeTheme("dark")).toBe("dark");
    expect(normalizeTheme("light")).toBe("light");
    expect(normalizeTheme(null)).toBe("light");
    expect(normalizeTheme("bogus")).toBe("light");
  });

  it("toggles between modes", () => {
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("light");
  });

  it("labels the toggle with the mode it leads to", () => {
    expect(themeToggleLabel("light")).toBe("Switch to dark theme");
    expect(themeToggleLabel("dark")).toBe("Switch to light theme");
  });
});
