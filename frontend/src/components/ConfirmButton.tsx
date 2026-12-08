/**
 * A button that asks for confirmation in a styled dialog before running
 * its action.
 *
 * WHY a dialog and not window.confirm: the design's confirms state the
 * consequence once, at the action point, and destructive ones can require
 * typing the object's name — a native confirm can carry neither.
 */
import { useState } from "react";
import type { ReactNode } from "react";

import ConfirmDialog from "./ConfirmDialog";

export default function ConfirmButton({
  title,
  message,
  detail,
  typed,
  danger = true,
  confirmLabel,
  onConfirm,
  children,
  className,
  disabled = false,
  ariaLabel,
}: {
  title?: string;
  message: string;
  detail?: string;
  typed?: string;
  danger?: boolean;
  confirmLabel?: string;
  onConfirm: () => void;
  children: ReactNode;
  className: string;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        className={className}
        aria-label={ariaLabel}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open && (
        <ConfirmDialog
          title={title ?? "Confirm"}
          body={message}
          detail={detail}
          typed={typed}
          danger={danger}
          confirmLabel={confirmLabel}
          onClose={() => setOpen(false)}
          onConfirm={onConfirm}
        />
      )}
    </>
  );
}
