/**
 * A small state pill.
 *
 * WHY one component for every badge: the fleet, sync, and user views show
 * many states in the same visual language, so the tone-to-colour mapping
 * lives here instead of being re-decided at each call site.
 */
import type { ReactNode } from "react";

const TONES = {
  ok: "vela-badge--success",
  warn: "vela-badge--warning",
  bad: "vela-badge--error",
  idle: "",
} as const;

export type BadgeTone = keyof typeof TONES;

export default function Badge({
  tone,
  children,
}: {
  tone: BadgeTone;
  children: ReactNode;
}) {
  const variant = TONES[tone];
  return (
    <span className={variant ? `vela-badge ${variant}` : "vela-badge"}>
      {children}
    </span>
  );
}
