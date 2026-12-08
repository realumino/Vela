/**
 * The light/dark switch. Shows the mode it leads to (moon in light, sun in
 * dark) and persists through lib/theme.
 */
import { useState } from "react";

import Icon from "./icons";
import { currentTheme, nextTheme, themeToggleLabel, toggleTheme } from "../lib/theme";
import type { Theme } from "../lib/theme";

export default function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const label = themeToggleLabel(theme);

  return (
    <button
      type="button"
      className={`btn-icon theme-toggle${className ? ` ${className}` : ""}`}
      aria-label={label}
      title={label}
      onClick={() => {
        toggleTheme();
        setTheme(nextTheme(theme));
      }}
    >
      <Icon name="moon" className="ic-moon" />
      <Icon name="sun" className="ic-sun" />
    </button>
  );
}
