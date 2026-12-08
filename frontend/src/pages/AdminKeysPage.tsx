/**
 * The panel's admin keys: one row per identity that may open the control
 * plane.
 *
 * WHY its own destination and not a card on Users: subscriber accounts and
 * panel credentials are different jobs even though both are "users" to the
 * operator. The list answers one question — which keys exist, and which
 * ones still work — and minting is a one-time plaintext handoff that must
 * not be buried under the fleet's user table.
 *
 * WHY minting is a two-stage dialog: stage one collects the label; stage
 * two shows the plaintext exactly once, after the key exists. The stage
 * switch happens in the open dialog so the key is never rendered before
 * the operator has committed to creating it.
 */
import { useCallback, useEffect, useState } from "react";

import { createAdminKey, disableAdminKey, listAdminKeys } from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import CopyButton from "../components/CopyButton";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Modal from "../components/Modal";
import { toast } from "../lib/toast";
import { usePageTitle } from "../lib/usePageTitle";
import { fmtTimestamp } from "../lib/format";
import type { AdminKeyCreatedOut, AdminKeyOut } from "../types";

export default function AdminKeysPage() {
  usePageTitle("Admin keys");
  const [keys, setKeys] = useState<AdminKeyOut[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [minting, setMinting] = useState(false);
  const [label, setLabel] = useState("");
  const [minted, setMinted] = useState<AdminKeyCreatedOut | null>(null);
  const [busy, setBusy] = useState(false);
  const [disabling, setDisabling] = useState<AdminKeyOut | null>(null);

  const load = useCallback(async () => {
    const result = await listAdminKeys();
    if (result.error) {
      setError(result.error);
      return;
    }
    setError(null);
    setKeys(result.data ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const mint = async () => {
    setBusy(true);
    const result = await createAdminKey(label.trim() || "untitled");
    setBusy(false);
    if (result.error || !result.data) {
      toast("bad", "Key not minted", result.error ?? undefined);
      return;
    }
    setMinted(result.data);
    await load();
  };

  const disable = async (key: AdminKeyOut) => {
    const result = await disableAdminKey(key.id);
    if (result.error) {
      toast("bad", "Key not disabled", result.error);
      return;
    }
    toast("ok", "Key disabled", "Scripts using it must switch to another key");
    await load();
  };

  return (
    <div className="view">
      <div className="page-head">
        <div className="grow">
          <h1 className="page-title">Admin keys</h1>
          <p className="page-sub">Each key grants full access to the panel.</p>
        </div>
        <div className="actions">
          <button className="btn btn-primary" type="button" onClick={() => setMinting(true)}>
            <Icon name="plus" />
            Mint key
          </button>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="note note-warn" style={{ marginBottom: 16 }}>
        <Icon name="alert" />
        <div className="body">
          <strong>Disabling the last active key locks you out of the panel.</strong> Recovery is{" "}
          <span className="mono">node scripts/admin_key.mjs create</span>.
        </div>
      </div>

      <div className="card">
        {keys === null ? (
          <div style={{ padding: "14px 18px 18px" }}>
            <div className="skel skel-row" />
            <div className="skel skel-row" />
          </div>
        ) : keys.length === 0 ? (
          <EmptyState
            icon="key"
            title="No keys yet"
            body="Mint the first key; it is shown once."
            action={
              <button className="btn btn-primary" type="button" onClick={() => setMinting(true)}>
                <Icon name="plus" />
                Mint key
              </button>
            }
          />
        ) : (
          <div className="scroll-x">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Label</th>
                  <th>Key id</th>
                  <th>Created</th>
                  <th>State</th>
                  <th className="ta-r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => {
                  const retired = key.disabled_at !== null;
                  return (
                    <tr key={key.id} style={retired ? { color: "var(--fg-3)" } : undefined}>
                      <td>
                        <span className="cell-main">{key.label}</span>
                      </td>
                      <td>
                        <span className="cell-mono">{key.id}</span>
                      </td>
                      <td className="cell-mono">{fmtTimestamp(key.created_at)}</td>
                      <td>
                        {retired ? (
                          <span className="pill pill-plain">disabled {key.disabled_at ? fmtTimestamp(key.disabled_at) : ""}</span>
                        ) : (
                          <span className="pill pill-ok">
                            <span className="dot" />
                            active
                          </span>
                        )}
                      </td>
                      <td className="ta-r">
                        {!retired && (
                          <button className="btn btn-secondary btn-sm" type="button" onClick={() => setDisabling(key)}>
                            Disable
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {minting && (
        <Modal
          title={minted ? "Admin key minted" : "Mint admin key"}
          description={minted ? "The key is shown once. Copy it now." : "Each key grants full access to the panel."}
          width={470}
          onClose={() => {
            setMinting(false);
            setMinted(null);
            setLabel("");
          }}
          footer={
            <>
              <span className="spacer" />
              {minted ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setMinting(false);
                    setMinted(null);
                    setLabel("");
                  }}
                >
                  Done
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-secondary" onClick={() => setMinting(false)}>
                    Close
                  </button>
                  <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void mint()}>
                    Mint key
                  </button>
                </>
              )}
            </>
          }
        >
          {minted ? (
            <>
              <div className="note note-danger">
                <Icon name="alert" />
                <div className="body" style={{ fontSize: 12.5 }}>
                  Copy the key now. It is shown once.
                </div>
              </div>
              <div className="field">
                <div className="row">
                  <label>Token</label>
                  <span className="spacer" />
                  <CopyButton text={minted.token} />
                </div>
                <div className="codeblock">
                  <pre>{minted.token}</pre>
                </div>
              </div>
            </>
          ) : (
            <>
              <Field label="Label" htmlFor="mk-label">
                <input
                  id="mk-label"
                  className="input"
                  placeholder="operator-2027-01"
                  value={label}
                  autoFocus
                  onChange={(event) => setLabel(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void mint();
                  }}
                />
                <span className="help">A display name.</span>
              </Field>
              <div className="note note-warn">
                <Icon name="alert" />
                <div className="body" style={{ fontSize: 12.5 }}>
                  Each key grants full access to the panel.
                </div>
              </div>
            </>
          )}
        </Modal>
      )}

      {disabling && (
        <ConfirmDialog
          title={`Disable "${disabling.label}"?`}
          body="The key stops working immediately. Scripts using it must switch to another key. Disabling the last active key locks you out of the panel."
          confirmLabel="Disable key"
          danger
          onClose={() => setDisabling(null)}
          onConfirm={() => {
            const key = disabling;
            setDisabling(null);
            void disable(key);
          }}
        />
      )}
    </div>
  );
}
