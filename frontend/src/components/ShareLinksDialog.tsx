/**
 * The share-link drawer for one user.
 *
 * WHY it fetches its own data: links are a read-only view over existing
 * config, access, key, and variant rows, and the list page does not need
 * to own that state. Warnings (a configless node, a disabled user) are
 * shown as-is — they explain an empty or partial list.
 */
import { useEffect, useState } from "react";

import { getUserLinks } from "../api";
import CopyButton from "./CopyButton";
import Drawer from "./Drawer";
import EmptyState from "./EmptyState";
import ErrorNote from "./ErrorNote";
import Icon from "./icons";
import SubscriptionCard from "./SubscriptionCard";
import type { ShareLink } from "../types";

export default function ShareLinksDialog({
  username,
  onClose,
}: {
  username: string;
  onClose: () => void;
}) {
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await getUserLinks(username);
      if (cancelled) {
        return;
      }
      if (result.error) {
        setError(result.error);
        setLinks([]);
        return;
      }
      setError(null);
      setLinks(result.data?.links ?? []);
      setWarnings(result.data?.warnings ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [username]);

  const nodeCount = new Set((links ?? []).map((link) => link.node)).size;

  return (
    <Drawer
      eyebrow="subscription"
      title={username}
      description={
        links === null ? (
          <span>loading…</span>
        ) : (
          <span>
            {links.length} link{links.length === 1 ? "" : "s"} across {nodeCount} node{nodeCount === 1 ? "" : "s"}
          </span>
        )
      }
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          {links && links.length > 0 && <CopyButton text={links.map((link) => link.uri).join("\n")} label="Copy all" />}
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <SubscriptionCard key={username} username={username} />
      {error && <ErrorNote>{error}</ErrorNote>}
      {warnings.length > 0 && (
        <div className="note note-warn">
          <Icon name="alert" />
          <div className="body">
            {warnings.map((warning) => (
              <div key={warning}>{warning}</div>
            ))}
          </div>
        </div>
      )}
      {links === null ? (
        <EmptyState icon="link" title="Loading links…" />
      ) : links.length === 0 ? (
        <EmptyState icon="link" title="No shareable links" body="Links appear once the user has access to a node with a config and a domain." />
      ) : (
        <div>
          {links.map((link) => (
            <div className="sharelink" key={`${link.node}-${link.inbound}-${link.outbound}-${link.profile ?? "direct"}`} style={{ padding: "9px 0" }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="small" style={{ fontWeight: 500 }}>
                  {link.label ?? `${link.inbound} → ${link.outbound}`}
                </span>
                {link.profile && (
                  <span className="pill pill-plain mono" style={{ fontSize: 12 }}>
                    {link.profile}
                  </span>
                )}
                <span className="spacer" />
                <span className="cell-sub trunc" style={{ maxWidth: 280, marginTop: 0 }}>
                  {`${link.inbound} → ${link.outbound}`}
                </span>
                <CopyButton text={link.uri} />
              </div>
              <div className="cell-sub trunc mt-4" style={{ maxWidth: 640 }}>
                {link.uri}
              </div>
            </div>
          ))}
        </div>
      )}
    </Drawer>
  );
}
