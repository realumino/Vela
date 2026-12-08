/*
 * Toast events. The emitter is imperative so any page can fire one without
 * prop drilling; ToastRoot subscribes and renders the stack.
 */

export type ToastKind = "ok" | "bad" | "info";

export interface ToastEvent {
  id: number;
  kind: ToastKind;
  title: string;
  sub?: string;
}

type Listener = (event: ToastEvent) => void;

const listeners = new Set<Listener>();
let seq = 0;

export function toast(kind: ToastKind, title: string, sub?: string) {
  const event: ToastEvent = { id: ++seq, kind, title, sub };
  for (const listener of listeners) listener(event);
}

export function onToast(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
