/**
 * A labelled form field with an optional inline hint.
 *
 * WHY the floating label: this is the design's outlined M3 field — the
 * control is 56px tall and the label sits on the border once the control
 * is focused or filled. Callers therefore put `placeholder=" "` on the
 * control so the empty state is detectable in CSS.
 */
import type { ReactNode } from "react";

export default function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="vela-field">
      {children}
      <span className="vela-field__label">{label}</span>
      {hint && <span className="vela-field__support">{hint}</span>}
    </label>
  );
}
