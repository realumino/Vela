/**
 * The user's subscription URL: display, copy, and rotation.
 *
 * The user editor supplies the shared user state. The standalone card
 * loads and updates the token for the share drawer.
 */
import { useEffect, useRef, useState } from "react";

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
  const mintInFlight = useRef(false);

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
    if (!user || mintInFlight.current) return;
    mintInFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await rotateSubToken(username);
      const token = result.data;
      if (result.error || !token) {
        setError(result.error ?? "Could not update the subscription URL.");
        return;
      }
      setUser({ ...user, sub_token: token.sub_token, sub_token_created_at: token.created_at });
    } finally {
      mintInFlight.current = false;
      setBusy(false);
    }
  };

  return <SubscriptionCardView user={user} error={error} busy={busy} onMint={mint} />;
}

export function SubscriptionCardView({
  user,
  error,
  busy,
  onMint,
}: {
  user: Pick<UserOut, "sub_token" | "sub_token_created_at"> | null;
  error: string | null;
  busy: boolean;
  onMint: () => Promise<void>;
}) {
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
              disabled={busy}
              onConfirm={() => void onMint()}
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
            <button className="btn btn-primary" type="button" disabled={busy || !user} onClick={() => void onMint()}>
              Generate subscription
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
