/*
 * Light/dark theme state. The attribute lives on <html> and is applied before
 * first paint by the inline script in index.html; this module only reads and
 * changes it, so every consumer stays in sync without a React context.
 */

export type Theme = "light" | "dark";

const STORAGE_KEY = "vela-theme";

export function normalizeTheme(value: unknown): Theme {
  return value === "dark" ? "dark" : "light";
}

export function currentTheme(): Theme {
  if (typeof document === "undefined") return "light";
  return normalizeTheme(document.documentElement.getAttribute("data-theme"));
}

/* The toggle shows the mode it leads to. */
export function nextTheme(current: Theme): Theme {
  return current === "dark" ? "light" : "dark";
}

export function themeToggleLabel(current: Theme): string {
  return current === "dark" ? "Switch to light theme" : "Switch to dark theme";
}

function apply(theme: Theme) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", theme);
}

export function setTheme(theme: Theme) {
  apply(theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* storage may be unavailable; the choice still holds for this session */
  }
}

export function toggleTheme() {
  setTheme(nextTheme(currentTheme()));
}
