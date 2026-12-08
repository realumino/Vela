/**
 * The confirm dialog the design uses instead of window.confirm: title,
 * consequence body, optional detail block, and an optional type-to-confirm
 * gate for destructive actions.
 *
 * WHY close-then-run: the action fires after the dialog closes, so the
 * result (toast or inline error) appears on a clean page, not under a
 * fading scrim.
 */
import { useState } from "react";

import Field from "./Field";
import Modal from "./Modal";

export default function ConfirmDialog({
  title,
  body,
  detail,
  typed,
  confirmLabel = "Confirm",
  danger = false,
  onConfirm,
  onClose,
}: {
  title: string;
  body?: string;
  detail?: string;
  /** When set, the confirm button stays disabled until the user types it. */
  typed?: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState("");
  const blocked = typed !== undefined && value.trim() !== typed;

  return (
    <Modal
      title={title}
      description={body}
      danger={danger}
      width={440}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={danger ? "btn btn-danger" : "btn btn-primary"}
            disabled={blocked}
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      {typed !== undefined && (
        <Field label={<>Type <span className="mono">{typed}</span> to confirm</>} htmlFor="cf-typed">
          <input
            id="cf-typed"
            className="input input-mono"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            autoComplete="off"
            spellCheck={false}
            autoFocus
          />
        </Field>
      )}
      {detail && (
        <div className="codeblock" style={{ maxHeight: 130 }}>
          <pre>{detail}</pre>
        </div>
      )}
    </Modal>
  );
}
