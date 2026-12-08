/**
 * A right-side drawer for views that stay open while the page behind them
 * is still meaningful (certificate domains, share links).
 *
 * WHY a drawer and not a modal: these lists are long, and the design keeps
 * the page visible beside them under a soft scrim.
 *
 * WHY a document-level Escape listener: the close button is pointer-only,
 * and the drawer is modal enough to trap a keyboard user otherwise.
 */
import { useEffect } from "react";
import type { ReactNode } from "react";

import Icon from "./icons";

export default function Drawer({
  eyebrow,
  title,
  titleExtra,
  description,
  onClose,
  footer,
  children,
}: {
  eyebrow?: string;
  title: string;
  /** Content rendered beside the title (state pills, per the design). */
  titleExtra?: ReactNode;
  description?: ReactNode;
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
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer-head">
          <div className="grow">
            {eyebrow && (
              <div className="eyebrow" style={{ marginBottom: 6 }}>
                {eyebrow}
              </div>
            )}
            <div className="row" style={{ gap: 9, flexWrap: "wrap" }}>
              <h2 className="page-title" style={{ fontSize: 18 }}>
                {title}
              </h2>
              {titleExtra}
            </div>
            {description && <div className="node-idline">{description}</div>}
          </div>
          <button type="button" className="btn-icon" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="card-foot row">{footer}</div>}
      </aside>
    </>
  );
}
