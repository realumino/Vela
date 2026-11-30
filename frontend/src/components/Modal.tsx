/**
 * A centred dialog: scrim, icon-headed title block, scrollable body, and
 * an optional action footer.
 *
 * WHY the overlay is two siblings and not a click-outside wrapper: the
 * modal is fixed-positioned over a full-screen scrim, so the scrim itself
 * carries the close affordance without an event bubbling through content.
 *
 * WHY a document-level Escape listener: the design has no close button, so
 * the keyboard's only dismissal path is this listener; the scrim covers the
 * pointer.
 */
import { useEffect } from "react";
import type { ReactNode } from "react";

import Icon from "./icons";
import type { IconName } from "./icons";

export default function Modal({
  title,
  description,
  icon,
  onClose,
  wide = false,
  footer,
  children,
}: {
  title: string;
  description?: string;
  icon?: IconName;
  onClose: () => void;
  wide?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <>
      <div className="vela-scrim" onClick={onClose} />
      <div
        className={wide ? "vela-dialog vela-dialog--wide" : "vela-dialog"}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="vela-dialog__head">
          {icon && (
            <span className="vela-dialog__icon" aria-hidden="true">
              <Icon name={icon} />
            </span>
          )}
          <h2 className="vela-dialog__headline">{title}</h2>
          {description && (
            <p className="vela-dialog__support">{description}</p>
          )}
        </div>
        <div className="vela-dialog__body">{children}</div>
        {footer && <div className="vela-dialog__actions">{footer}</div>}
      </div>
    </>
  );
}
