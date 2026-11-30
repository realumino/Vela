/**
 * The DNS API credential card: one row per stored token, plus a dialog
 * that verifies and saves a new or replacement token.
 *
 * WHY verify and save are separate actions: verification talks to
 * Cloudflare with the pasted token and stores nothing; saving verifies and
 * seals. An operator can check a token before committing it, and the
 * "verified: N zones" line is the proof the count came from the live API,
 * not from a stale row.
 *
 * WHY the token is an input and never a display: the server stores only
 * the sealed form and returns nothing readable, so rows carry a sealed
 * state and the plaintext exists only while the operator is typing it.
 *
 * WHY inactive rows keep an Activate action: a newly stored credential is
 * inactive by design, and issuance uses the active row only — without the
 * action a stored token could never be put to work.
 */
import { useCallback, useEffect, useState } from "react";

import {
  activateDnsCredential,
  deleteDnsCredential,
  listDnsCredentials,
  saveDnsCredential,
  verifyDnsToken,
} from "../api";
import Badge from "../components/Badge";
import ConfirmButton from "../components/ConfirmButton";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Modal from "../components/Modal";
import { inputClass } from "../components/styles";
import { fmtTimestamp } from "../lib/format";
import type { DnsCredentialOut } from "../types";

/** WHAT: the token form's target — a new row, or one row being replaced. */
type Editing = { id: string | null };

export default function DnsCredentialCard() {
  const [rows, setRows] = useState<DnsCredentialOut[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [label, setLabel] = useState("");
  const [token, setToken] = useState("");
  const [makeActive, setMakeActive] = useState(false);
  const [verified, setVerified] = useState<{ zones: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const result = await listDnsCredentials();
    if (result.error) {
      setError(result.error);
      return;
    }
    setError(null);
    setRows(result.data ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const open = (row: DnsCredentialOut | null) => {
    setEditing({ id: row?.id ?? null });
    setLabel(row?.label ?? "");
    setToken("");
    setMakeActive(false);
    setVerified(null);
    setNotice(null);
  };

  const close = () => {
    setEditing(null);
    setLabel("");
    setToken("");
    setMakeActive(false);
    setVerified(null);
    setNotice(null);
  };

  const check = async () => {
    if (!token.trim()) {
      setNotice("Paste a token to verify first.");
      return;
    }
    setBusy(true);
    setNotice(null);
    const result = await verifyDnsToken(token.trim());
    setBusy(false);
    if (result.error) {
      setNotice(`Verify failed: ${result.error}`);
      return;
    }
    setVerified({ zones: result.data?.zones ?? 0 });
  };

  const save = async () => {
    const name = label.trim();
    const value = token.trim();
    if (!name || !value) {
      setNotice("Label and token are both required.");
      return;
    }
    setBusy(true);
    setNotice(null);
    const result = await saveDnsCredential({
      label: name,
      token: value,
      ...(editing?.id ? { id: editing.id } : {}),
    });
    if (result.error) {
      setBusy(false);
      setNotice(`Save failed: ${result.error}`);
      return;
    }
    if (makeActive && result.data) {
      const activated = await activateDnsCredential(result.data.id);
      if (activated.error) {
        setBusy(false);
        setNotice(`Saved, but activation failed: ${activated.error}`);
        await load();
        return;
      }
    }
    setBusy(false);
    close();
    await load();
  };

  const activate = async (row: DnsCredentialOut) => {
    const result = await activateDnsCredential(row.id);
    if (result.error) {
      setNotice(`Activate failed: ${result.error}`);
      return;
    }
    setNotice(`"${row.label}" is now the credential issuance runs on.`);
    await load();
  };

  const remove = async (row: DnsCredentialOut) => {
    const result = await deleteDnsCredential(row.id);
    if (result.error) {
      setNotice(`Delete failed: ${result.error}`);
      return;
    }
    setNotice(`"${row.label}" deleted.`);
    await load();
  };

  return (
    <section className="vela-card">
      <div className="vela-card__head">
        <div className="cert-cardhead__text">
          <h2 className="vela-card__title">DNS credential</h2>
          <span className="vela-card__meta">
            {rows === null ? "Loading…" : `${rows.length} stored`}
          </span>
        </div>
        <button
          type="button"
          className="vela-btn vela-btn--text vela-btn--sm"
          aria-haspopup="dialog"
          onClick={() => open(null)}
        >
          <Icon name="plus" />
          New credential
        </button>
      </div>

      {error && (
        <div className="vela-card__body">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {notice && !editing && (
        <div className="vela-card__body">
          <ErrorNote>{notice}</ErrorNote>
        </div>
      )}

      {rows !== null && rows.length > 0 && (
        <div className="vela-card__body vela-card__body--flush">
          {rows.map((row) => (
            <div key={row.id} className="cert-credrow">
              <span className="cert-credrow__glyph" aria-hidden="true">
                <Icon name="globe" />
              </span>
              <div className="cert-credrow__text">
                <span className="vela-title-small">{row.label}</span>
                <span className="vela-body-small vela-muted cert-truncate">
                  Updated {fmtTimestamp(row.updated_at)} · sealed
                </span>
              </div>
              <Badge tone={row.active ? "ok" : "idle"}>
                {row.active ? "active" : "stored"}
              </Badge>
              <div className="cert-credrow__actions">
                {!row.active && (
                  <button
                    type="button"
                    className="vela-btn vela-btn--text vela-btn--sm"
                    onClick={() => void activate(row)}
                  >
                    Activate
                  </button>
                )}
                <button
                  type="button"
                  className="vela-btn vela-btn--text vela-btn--sm"
                  onClick={() => open(row)}
                >
                  Replace token
                </button>
                <ConfirmButton
                  className="vela-iconbtn vela-iconbtn--sm"
                  ariaLabel={`Delete ${row.label}`}
                  message={`Delete the DNS credential "${row.label}"? Issuance falls back to the deployment secret until a new one is stored.`}
                  onConfirm={() => void remove(row)}
                >
                  <Icon name="trash-2" />
                </ConfirmButton>
              </div>
            </div>
          ))}
          <p className="vela-card__note">
            The active credential is used for every DNS-01 challenge; stored
            tokens are sealed and never shown again.
          </p>
        </div>
      )}
      {rows !== null && rows.length === 0 && (
        <div className="vela-card__body">
          <EmptyState>
            No stored credential — every issuance fails with &quot;no DNS
            credential configured&quot; until one is saved and activated.
          </EmptyState>
        </div>
      )}

      {editing && (
        <Modal
          title="DNS credential"
          description="Verify a Cloudflare API token before it is stored; the plane seals it and never shows it again."
          icon="key-round"
          onClose={close}
          footer={
            <>
              <button
                type="button"
                className="vela-btn vela-btn--text"
                onClick={close}
              >
                Cancel
              </button>
              <button
                type="button"
                className="vela-btn vela-btn--filled"
                disabled={busy || !label.trim() || !token.trim()}
                onClick={() => void save()}
              >
                {busy ? "Saving…" : "Save credential"}
              </button>
            </>
          }
        >
          <Field label="Label">
            <input
              className={inputClass}
              value={label}
              maxLength={100}
              placeholder=" "
              autoComplete="off"
              aria-label="DNS credential label"
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <div>
            <div className="dns-verify">
              <div className="vela-field dns-verify__field">
                <input
                  className={inputClass}
                  type="password"
                  value={token}
                  placeholder="Cloudflare API token"
                  autoComplete="off"
                  aria-label="Cloudflare API token"
                  onChange={(event) => setToken(event.target.value)}
                />
                <span className="vela-field__label">API token</span>
              </div>
              <button
                type="button"
                className="vela-btn vela-btn--text"
                disabled={busy}
                onClick={() => void check()}
              >
                Verify
              </button>
            </div>
            {verified && (
              <span className="dns-verify__status" role="status">
                <Icon name="circle-check" />
                verified: {verified.zones} zone
                {verified.zones === 1 ? "" : "s"}
              </span>
            )}
          </div>
          {notice && <ErrorNote>{notice}</ErrorNote>}
          <div className="dns-check">
            <label className="vela-check vela-label-large">
              <input
                type="checkbox"
                checked={makeActive}
                onChange={(event) => setMakeActive(event.target.checked)}
              />
              <span>Make this the active credential</span>
            </label>
            <span className="dns-check__support vela-body-small vela-muted">
              A new row is inactive until activated; only the active row is
              used for issuance.
            </span>
          </div>
        </Modal>
      )}
    </section>
  );
}
