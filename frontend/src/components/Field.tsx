/**
 * A labelled form field with optional hint and error, in the design's
 * label-above-control shape.
 *
 * WHY label is a sibling and not a wrapper: the design puts the label
 * above the control; pass `htmlFor` and an `id` on the control to keep
 * them associated.
 */
import type { ReactNode } from "react";

import Icon from "./icons";

export default function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <span className="help">{hint}</span>}
      {error && (
        <span className="err">
          <Icon name="alert" />
          {error}
        </span>
      )}
    </div>
  );
}
