import { describe, expect, it, vi } from "vitest";
import { onToast, toast } from "./toast";

describe("toast bus", () => {
  it("delivers an event to every listener", () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = onToast(a);
    const offB = onToast(b);

    toast("ok", "Saved", "sub");

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(a.mock.calls[0][0]).toMatchObject({ kind: "ok", title: "Saved", sub: "sub" });
    offA();
    offB();
  });

  it("stops delivering after unsubscribe", () => {
    const listener = vi.fn();
    const off = onToast(listener);

    off();
    toast("bad", "Failed");

    expect(listener).not.toHaveBeenCalled();
  });

  it("assigns distinct ids", () => {
    const seen: number[] = [];
    const off = onToast((event) => seen.push(event.id));

    toast("info", "one");
    toast("info", "two");

    expect(seen[0]).not.toBe(seen[1]);
    off();
  });
});
