/**
 * A right-side drawer for views that stay open while the page behind them
 * is still meaningful (share links, certificate runs).
 *
 * WHY a drawer and not a modal: these lists are long and read-only, and the
 * design keeps the page visible beside them.
 *
 * WHY a document-level Escape listener: the close button is pointer-only,
 * and the drawer is modal enough to trap a keyboard user otherwise.
 */
import { useEffect } from "react";
import type { ReactNode } from "react";

import Icon from "./icons";

export default function Drawer({
  title,
  description,
  onClose,
  footer,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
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
      <aside
        className="vela-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="vela-drawer__head">
          <div className="vela-stack">
            <h2 className="vela-drawer__title">{title}</h2>
            {description && <p className="vela-drawer__desc">{description}</p>}
          </div>
          <button
            type="button"
            className="vela-iconbtn"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon name="x" />
          </button>
        </div>
        <div className="vela-drawer__body">{children}</div>
        {footer && <div className="vela-drawer__foot">{footer}</div>}
      </aside>
    </>
  );
}
