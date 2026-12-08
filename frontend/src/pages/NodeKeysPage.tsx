/**
 * The node's REALITY tab: the panel-owned public keys, one per REALITY
 * inbound.
 *
 * WHY only public keys are shown: the private key never leaves the process,
 * and clients only need `pbk`. Rotation is deliberate and breaks every link
 * that used the old key, so both actions are confirm-gated and the node
 * state is refreshed afterwards (the render now carries the new key).
 */
import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router";

import { getNodeReality, rotateNodeReality, rotateNodeRealityKey } from "../api";
import ConfirmButton from "../components/ConfirmButton";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Icon from "../components/icons";
import { fmtTimestamp } from "../lib/format";
import { toast } from "../lib/toast";
import { usePageTitle } from "../lib/usePageTitle";
import type { RealityKey } from "../types";
import type { NodeOutletContext } from "./NodeLayout";

export default function NodeKeysPage() {
  const { nodeId, node, reload } = useOutletContext<NodeOutletContext>();
  usePageTitle(`${node.label} · REALITY`);
  const [keys, setKeys] = useState<RealityKey[] | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [rotating, setRotating] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await getNodeReality(nodeId);
    if (result.status === 404) {
      setKeys(null);
      setError(null);
      return;
    }
    if (result.error) {
      setError(result.error);
      return;
    }
    setError(null);
    setKeys(result.data?.keys ?? []);
  }, [nodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const rotate = async (inboundId: string) => {
    setRotating(inboundId);
    const result = await rotateNodeRealityKey(nodeId, inboundId);
    setRotating(null);
    if (result.error) {
      toast("bad", "Key not rotated", result.error);
      return;
    }
    toast("ok", "Key rotated", "Clients must re-import their links");
    await load();
    await reload();
  };

  const rotateAll = async () => {
    setRotating("*");
    const result = await rotateNodeReality(nodeId);
    setRotating(null);
    if (result.error) {
      toast("bad", "Keys not rotated", result.error);
      return;
    }
    toast("ok", "Keys rotated", "Clients must re-import their links");
    await load();
    await reload();
  };

  return (
    <div className="stack">
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="note note-info">
        <Icon name="shield" />
        <div className="body">
          Public keys derived from the node's REALITY key pairs. Clients use them as <span className="mono">pbk</span>.
        </div>
      </div>

      {keys === undefined ? (
        <div className="card">
          <div className="card-body" style={{ padding: "14px 18px 18px" }}>
            <div className="skel skel-row" />
            <div className="skel skel-row" />
          </div>
        </div>
      ) : keys === null ? (
        <div className="card">
          <EmptyState
            icon="shield"
            title="No REALITY inbounds"
            body="This node has no config, so it has no REALITY inbounds."
          />
        </div>
      ) : keys.length === 0 ? (
        <div className="card">
          <EmptyState
            icon="shield"
            title="No REALITY inbounds in this node's config"
            body="Add a REALITY inbound to the authored config, then save it."
          />
        </div>
      ) : (
        <div className="card">
          <div className="card-head">
            <span className="title">REALITY keys</span>
            <span className="sub">one key pair per REALITY inbound</span>
            <div className="end">
              {keys.length > 1 && (
                <ConfirmButton
                  className="btn btn-secondary btn-sm"
                  disabled={rotating !== null}
                  title="Rotate all REALITY keys?"
                  message="Every REALITY inbound on this node gets a new key pair. Clients must re-import their links to connect again."
                  confirmLabel="Rotate all keys"
                  onConfirm={() => void rotateAll()}
                >
                  <Icon name="rotate" />
                  {rotating === "*" ? "Rotating…" : "Rotate all"}
                </ConfirmButton>
              )}
            </div>
          </div>
          <div className="scroll-x">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Inbound</th>
                  <th>Public key</th>
                  <th>Rotated</th>
                  <th className="ta-r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => (
                  <tr key={key.inbound_id}>
                    <td>
                      <span className="cell-main mono" style={{ fontSize: 12.5 }}>
                        {key.tag}
                      </span>
                      <div className="cell-sub">{key.label || key.inbound_id}</div>
                    </td>
                    <td>
                      {key.public_key ? (
                        <div className="row" style={{ gap: 6 }}>
                          <span className="cell-mono trunc" style={{ maxWidth: 300 }} title={key.public_key}>
                            {key.public_key}
                          </span>
                          <button
                            type="button"
                            className="copybtn"
                            aria-label="Copy public key"
                            onClick={() => void navigator.clipboard.writeText(key.public_key!)}
                          >
                            <Icon name="copy" />
                          </button>
                        </div>
                      ) : (
                        <span className="small-2 muted">Pending — generated on the next render.</span>
                      )}
                    </td>
                    <td className="cell-mono">{key.created_at ? fmtTimestamp(key.created_at) : "—"}</td>
                    <td className="ta-r">
                      <ConfirmButton
                        className="btn btn-secondary btn-sm"
                        disabled={rotating !== null}
                        title="Rotate this key?"
                        message="This inbound gets a new key pair. Clients must re-import their links to connect again."
                        confirmLabel="Rotate key"
                        onConfirm={() => void rotate(key.inbound_id)}
                      >
                        {rotating === key.inbound_id ? "Rotating…" : "Rotate"}
                      </ConfirmButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
