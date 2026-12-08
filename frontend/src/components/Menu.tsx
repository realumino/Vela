/**
 * A row-action menu, ported from the design: it lives at the top layer and
 * is positioned from its trigger button, so a horizontal scroll container
 * along the table can never clip it.
 *
 * WHY fixed positioning from the trigger: the design right-aligns the menu
 * to its trigger and flips it above when the viewport bottom is near.
 *
 * WHY outside-mousedown and not click: a click on the trigger re-enters
 * before the state update; mousedown-elsewhere closes without racing.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";

import Icon from "./icons";
import type { IconName } from "./icons";

export type MenuItem =
  | {
      icon?: IconName;
      label: string;
      danger?: boolean;
      onSelect: () => void;
    }
  | "sep";

export default function Menu({
  anchor,
  items,
  onClose,
}: {
  /** The trigger button element the menu aligns to. */
  anchor: HTMLElement | null;
  items: MenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Pick<CSSProperties, "left" | "top">>();

  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu || !anchor) return;
    const ar = anchor.getBoundingClientRect();
    const mr = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(ar.right - mr.width, window.innerWidth - mr.width - 8));
    let top = ar.bottom + 6;
    if (top + mr.height > window.innerHeight - 8) {
      top = Math.max(8, ar.top - mr.height - 6);
    }
    setPos({ left, top });
  }, [anchor]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (ref.current && !ref.current.contains(target) && !(anchor && anchor.contains(target))) {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onDown);
    };
  }, [anchor, onClose]);

  return createPortal(
    <div className="menu" role="menu" ref={ref} style={pos}>
      {items.map((item, index) =>
        item === "sep" ? (
          <div className="sep" key={index} />
        ) : (
          <button
            type="button"
            key={index}
            role="menuitem"
            className={item.danger ? "danger" : undefined}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            <Icon name={item.icon ?? "chev-r"} />
            {item.label}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
