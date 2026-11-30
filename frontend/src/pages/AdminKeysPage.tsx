/**
 * The panel's admin keys: one row per identity that may open the control
 * plane.
 *
 * WHY its own page and not a card on Users: subscriber accounts and panel
 * credentials are different jobs even though both are "users" to the
 * operator. The list answers one question — which keys exist, and which
 * ones still work — and minting is a one-time plaintext handoff that must
 * not be buried under the fleet's user table.
 *
 * WHY Cancel goes back to Users: the page is reached from the Access nav
 * group beside Users, and a key is minted for a person or a CI runner whose
 * context is the user list.
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router";

import { createAdminKey, disableAdminKey, listAdminKeys } from "../api";
import AdminKeyDialog from "../components/AdminKeyDialog";
import Badge from "../components/Badge";
import ConfirmButton from "../components/ConfirmButton";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Modal from "../components/Modal";
import { inputClass } from "../components/styles";
import { fmtTimestamp } from "../lib/format";
import type { AdminKeyCreatedOut, AdminKeyOut } from "../types";

export default function AdminKeysPage() {
  const navigate = useNavigate();
  const [keys, setKeys] = useState<AdminKeyOut[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [minted, setMinted] = useState<AdminKeyCreatedOut | null>(null);
  const [busy, setBusy] = useState(false);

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

  const create = async () => {
    const value = label.trim();
    if (!value) {
      setNotice("Give the key a label first.");
      return;
    }
    setBusy(true);
    setNotice(null);
    const result = await createAdminKey(value);
    setBusy(false);
    if (result.error) {
      setNotice(`Mint failed: ${result.error}`);
      return;
    }
    setLabel("");
    setCreating(false);
    setMinted(result.data!);
    await load();
  };

  const disable = async (key: AdminKeyOut) => {
    const result = await disableAdminKey(key.id);
    if (result.error) {
      setNotice(`Disable failed: ${result.error}`);
      return;
    }
    setNotice(`Key "${key.label}" disabled; its bearer is rejected immediately.`);
    await load();
  };

  const active = (keys ?? []).filter((key) => key.disabled_at === null).length;
  const disabled = (keys?.length ?? 0) - active;

  return (
    <>
      <div className="vela-pagehead">
        <div className="vela-pagehead__text">
          <h1 className="vela-pagehead__title">Admin keys</h1>
        </div>
        <div className="vela-pagehead__actions">
          <button
            type="button"
            className="vela-btn vela-btn--text"
            onClick={() => navigate("/users")}
          >
            Cancel
          </button>
          <button
            type="button"
            className="vela-btn vela-btn--filled"
            aria-haspopup="dialog"
            aria-expanded={creating}
            onClick={() => {
              setCreating(!creating);
              setNotice(null);
            }}
          >
            <Icon name="plus" />
            New key
          </button>
        </div>
      </div>

      <div className="page-body">
        {error && <ErrorNote>{error}</ErrorNote>}
        {notice && !creating && <ErrorNote>{notice}</ErrorNote>}

        <section className="vela-card overflow-hidden">
          <div className="vela-card__head flex-wrap">
            <div className="flex min-w-0 flex-wrap items-baseline gap-3">
              <h2 className="vela-card__title">Keys</h2>
              <span className="vela-card__meta">
                {keys === null
                  ? "Loading…"
                  : `${keys.length} ${keys.length === 1 ? "identity" : "identities"}`}
              </span>
            </div>
            {keys !== null && (
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="ok">{active} active</Badge>
                <Badge tone="idle">{disabled} disabled</Badge>
              </div>
            )}
          </div>
          {keys === null ? (
            <div className="vela-card__body">
              <span className="vela-body-medium vela-muted">Loading keys…</span>
            </div>
          ) : keys.length === 0 ? (
            <div className="vela-card__body">
              <span className="vela-body-medium vela-muted">
                No keys yet — create the first one.
              </span>
            </div>
          ) : (
            <ul className="m-0 flex list-none flex-col divide-y divide-[color:var(--vela-outline-variant)] p-0">
              {keys.map((key) => {
                const retired = key.disabled_at !== null;
                return (
                  <li
                    key={key.id}
                    className="grid min-h-[72px] grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 max-[720px]:grid-cols-[40px_minmax(0,1fr)] max-[720px]:gap-y-2.5 max-[720px]:px-4"
                  >
                    <span
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--vela-surface-container-high)] text-[var(--vela-on-surface-variant)] [&_svg]:size-5"
                      aria-hidden="true"
                    >
                      <Icon name="key-round" />
                    </span>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h3 className="vela-title-medium m-0 max-w-full truncate">
                          {key.label}
                        </h3>
                        <Badge tone={retired ? "idle" : "ok"}>
                          {retired ? "disabled" : "active"}
                        </Badge>
                      </div>
                      <p className="vela-body-small vela-muted m-0 truncate">
                        Created {fmtTimestamp(key.created_at)}
                        {retired &&
                          ` · disabled ${fmtTimestamp(key.disabled_at)}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-4 max-[720px]:col-start-2 max-[720px]:justify-self-start">
                      {retired ? (
                        <span className="vela-body-small vela-muted whitespace-nowrap">
                          —
                        </span>
                      ) : (
                        <ConfirmButton
                          className="vela-btn vela-btn--danger vela-btn--sm"
                          ariaLabel={`Disable ${key.label}`}
                          message={`Disable the admin key "${key.label}"? Anything signed in with it stops working immediately.`}
                          onConfirm={() => void disable(key)}
                        >
                          Disable
                        </ConfirmButton>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {creating && (
        <Modal
          title="New key"
          icon="key-round"
          onClose={() => setCreating(false)}
          footer={
            <>
              <button
                type="button"
                className="vela-btn vela-btn--text"
                onClick={() => setCreating(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="vela-btn vela-btn--filled"
                disabled={busy || !label.trim()}
                onClick={() => void create()}
              >
                {busy ? "Creating…" : "Create key"}
              </button>
            </>
          }
        >
          {notice && <ErrorNote>{notice}</ErrorNote>}
          <Field label="Label" hint="e.g. laptop or CI">
            <input
              className={inputClass}
              value={label}
              maxLength={100}
              autoFocus
              placeholder=" "
              aria-label="New admin key label"
              onChange={(event) => setLabel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void create();
              }}
            />
          </Field>
        </Modal>
      )}

      {minted && (
        <AdminKeyDialog minted={minted} onClose={() => setMinted(null)} />
      )}
    </>
  );
}
