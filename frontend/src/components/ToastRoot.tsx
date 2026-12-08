/**
 * The toast stack: bottom-right, at most four entries, each auto-dismissed
 * after ~4s. Hovering a toast pauses its timer; leaving gives it a shorter
 * grace period.
 *
 * WHY a subscribed root instead of a context hook: pages fire toasts
 * imperatively (lib/toast), matching how the design prototype emits them.
 */
import { useEffect, useRef, useState } from "react";

import Icon from "./icons";
import { onToast } from "../lib/toast";
import type { ToastEvent } from "../lib/toast";

const KIND_ICON = {
  ok: "check",
  bad: "alert",
  info: "info",
} as const;

const KIND_CLASS = {
  ok: "t-ok",
  bad: "t-bad",
  info: "t-info",
} as const;

export default function ToastRoot() {
  const [items, setItems] = useState<ToastEvent[]>([]);

  useEffect(
    () =>
      onToast((event) => {
        // Keep the four most recent; older ones drop without animation.
        setItems((prev) => [...prev.slice(-3), event]);
      }),
    [],
  );

  return (
    <div id="toast-root" role="status" aria-live="polite">
      {items.map((item) => (
        <ToastItem key={item.id} event={item} onClose={() => setItems((prev) => prev.filter((i) => i.id !== item.id))} />
      ))}
    </div>
  );
}

function ToastItem({ event, onClose }: { event: ToastEvent; onClose: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    timer.current = setTimeout(onClose, 4200);
    return () => clearTimeout(timer.current);
    // The close identity stays fixed for the item's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="toast"
      onMouseEnter={() => clearTimeout(timer.current)}
      onMouseLeave={() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(onClose, 2500);
      }}
    >
      <Icon name={KIND_ICON[event.kind]} className={KIND_CLASS[event.kind]} />
      <div className="grow">
        <div className="ttl">{event.title}</div>
        {event.sub && <div className="sub">{event.sub}</div>}
      </div>
      <button type="button" className="x" aria-label="Dismiss" onClick={onClose}>
        <Icon name="x" />
      </button>
    </div>
  );
}
