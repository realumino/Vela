/**
 * A small state pill.
 *
 * WHY one component for every badge: the fleet, sync, and user views show
 * many states in the same visual language, so the tone-to-color mapping
 * lives here instead of being re-decided at each call site.
 */
import type { ReactNode } from "react";

const TONES = {
  ok: "pill pill-ok",
  warn: "pill pill-warn",
  bad: "pill pill-danger",
  idle: "pill pill-plain",
} as const;

export type BadgeTone = keyof typeof TONES;

export default function Badge({
  tone,
  children,
}: {
  tone: BadgeTone;
  children: ReactNode;
}) {
  return <span className={TONES[tone]}>{children}</span>;
}
