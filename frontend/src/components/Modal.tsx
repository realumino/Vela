/**
 * A centred dialog: full-screen scrim, head with title and close button, a
 * scrollable body, and an optional action footer. Dialog width comes from
 * the `--dialog-w` custom property so wide dialogs (token + cloud-init)
 * and narrow confirms share one anatomy.
 *
 * WHY the scrim wraps the dialog and not sits beside it: the backdrop is
 * the close affordance for pointer users; clicks inside the dialog are
 * filtered by target identity instead of stopPropagation.
 *
 * WHY a document-level Escape listener: Escape is the keyboard's dismissal
 * path; there is no focus trap (matching the design prototype).
 */
import { useEffect, useId } from "react";
import type { CSSProperties, ReactNode } from "react";

import Icon from "./icons";

export default function Modal({
  title,
  description,
  onClose,
  danger = false,
  wide = false,
  width,
  footer,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  /** Colors the title for destructive confirms. */
  danger?: boolean;
  wide?: boolean;
  /** Fixed content width in px; wins over `wide`. */
  width?: number;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const style = { "--dialog-w": `${width ?? (wide ? 780 : 560)}px` } as CSSProperties;

  return (
    <div
      className="backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog" style={style} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="dialog-head">
          <div className="grow">
            <div className="title" id={titleId} style={danger ? { color: "var(--danger-fg)" } : undefined}>
              {title}
            </div>
            {description && <div className="sub">{description}</div>}
          </div>
          <button type="button" className="btn-icon close" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
        {footer && <div className="dialog-foot">{footer}</div>}
      </div>
    </div>
  );
}
