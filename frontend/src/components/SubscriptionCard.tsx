/**
 * The user's subscription URL: display, copy, and rotation.
 *
 * WHY it fetches its own user: the card is mounted in two places (the share
 * drawer and the user edit page), and owning its fetch plus its token state
 * means rotation behaves identically everywhere with no parent plumbing.
 * The token is a capability URL, re-displayable by design (plaintext at
 * rest) — this card is the only place the SPA shows it.
 */
import { useEffect, useState } from "react";

import { getUser, rotateSubToken } from "../api";
import ConfirmButton from "./ConfirmButton";
import ErrorNote from "./ErrorNote";
import Icon from "./icons";
import { fmtTimestamp } from "../lib/format";
import { subscriptionUrl } from "../lib/subscription";
import type { UserOut } from "../types";

export default function SubscriptionCard({ username }: { username: string }) {
  const [user, setUser] = useState<UserOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await getUser(username);
      if (cancelled) {
        return;
      }
      if (result.error || !result.data) {
        setError(result.error ?? "user not found");
        return;
      }
      setError(null);
      setUser(result.data);
    })();
    return () => {
      cancelled = true;
    };
  }, [username]);

  const mint = async () => {
    setBusy(true);
    const result = await rotateSubToken(username);
    setBusy(false);
    if (result.error || !result.data) {
      setError(result.error ?? "rotation failed");
      return;
    }
    setError(null);
    // Patch the local copy so the URL updates without a refetch.
    setUser((current) =>
      current
        ? {
            ...current,
            sub_token: result.data!.sub_token,
            sub_token_created_at: result.data!.created_at,
          }
        : current,
    );
  };

  const url = subscriptionUrl(window.location.origin, user?.sub_token ?? null);

  return (
    <div className="card">
      <div className="card-head">
        <span className="title">Subscription</span>
        {user?.sub_token && (
          <div className="end">
            <ConfirmButton
              className="btn btn-danger btn-sm"
              title="Rotate subscription URL?"
              message="The old URL stops working immediately. Clients using it must import the new URL."
              confirmLabel="Rotate now"
              onConfirm={() => void mint()}
            >
              Rotate
            </ConfirmButton>
          </div>
        )}
      </div>
      {error && (
        <div style={{ padding: "0 18px 14px" }}>
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {url ? (
        <div className="card-body" style={{ paddingTop: 12 }}>
          <div className="codeblock">
            <pre>{url}</pre>
          </div>
          <div className="row mt-8" style={{ gap: 6 }}>
            <span className="small-2 muted num">
              token rotated {user?.sub_token_created_at ? fmtTimestamp(user.sub_token_created_at) : "—"}
            </span>
          </div>
          <div className="note note-warn mt-12">
            <div className="body" style={{ fontSize: 12.5 }}>
              Anyone with this URL can fetch the user's subscription. Rotate it if it leaks.
            </div>
          </div>
        </div>
      ) : (
        <div className="empty" style={{ padding: "34px 20px" }}>
          <div className="glyph">
            <Icon name="link" />
          </div>
          <div className="ttl">No subscription yet</div>
          <div className="body">Generate a subscription URL once access is granted.</div>
          <div className="acts">
            <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void mint()}>
              Generate subscription
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
