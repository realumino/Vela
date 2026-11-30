/**
 * The sign-in gate: one admin key, one input.
 *
 * WHY the validation fetch does not go through api.ts's request(): the
 * request() helper attaches the STORED key and, on 401, clears it —
 * during sign-in neither has happened yet, so checkAdminKey takes the
 * key to test as an argument and touches no storage.
 */
import { useState } from "react";
import type { FormEvent } from "react";

import { checkAdminKey } from "../api";
import { setAdminKey } from "../lib/auth";
import ErrorNote from "../components/ErrorNote";
import Icon, { BrandMark } from "../components/icons";

export default function LoginPage({ onLogin }: { onLogin: () => void }) {
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const candidate = key.trim();
    if (!candidate || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const ok = await checkAdminKey(candidate);
    setBusy(false);
    if (ok) {
      setAdminKey(candidate);
      onLogin();
    } else {
      setError("Admin key rejected — check the key and try again.");
    }
  }

  return (
    <main className="signin-page">
      <section className="signin-brand" aria-labelledby="signin-brand-name">
        <div className="signin-brand__top">
          <div className="signin-brand__lockup">
            <span className="signin-mark" aria-hidden="true">
              <BrandMark />
            </span>
            <span className="vela-title-large" id="signin-brand-name">
              Vela
            </span>
          </div>
          <span className="vela-badge vela-badge--outline signin-brand__badge">
            Admin
          </span>
        </div>

        <div className="signin-brand__body">
          <div
            className="signin-map"
            role="img"
            aria-label="Admin console modules around the control plane: nodes, certificates, users and admin keys."
          >
            <span className="signin-map__ring" aria-hidden="true" />
            <span className="signin-map__sat signin-map__sat--top">
              <span className="signin-map__tile" aria-hidden="true">
                <Icon name="server" />
              </span>
              <span className="signin-map__label">Nodes</span>
            </span>
            <span className="signin-map__sat signin-map__sat--left">
              <span className="signin-map__tile" aria-hidden="true">
                <Icon name="shield-check" />
              </span>
              <span className="signin-map__label">Certificates</span>
            </span>
            <span className="signin-map__center" aria-hidden="true">
              <BrandMark />
              <span>Control plane</span>
            </span>
            <span className="signin-map__sat signin-map__sat--right">
              <span className="signin-map__tile" aria-hidden="true">
                <Icon name="users" />
              </span>
              <span className="signin-map__label">Users</span>
            </span>
            <span className="signin-map__sat signin-map__sat--bottom">
              <span className="signin-map__tile" aria-hidden="true">
                <Icon name="key-round" />
              </span>
              <span className="signin-map__label">Admin keys</span>
            </span>
          </div>
        </div>

        <div className="signin-brand__foot">
          <span className="vela-body-small">Admin API · v1</span>
        </div>
      </section>

      <section className="signin-auth">
        <div className="signin-auth__inner">
          <article className="signin-card">
            <div className="signin-card__head">
              <span className="signin-card__mark" aria-hidden="true">
                <BrandMark />
              </span>
              <span className="vela-label-medium signin-card__name">
                Vela Admin
              </span>
            </div>

            <h1 className="vela-headline-small signin-heading" id="signin-heading">
              Sign in
            </h1>

            <form
              className="signin-form"
              onSubmit={submit}
              aria-labelledby="signin-heading"
            >
              <div className="signin-field">
                <label className="vela-field">
                  <input
                    className="vela-field__input"
                    id="admin-key"
                    name="admin-key"
                    type={reveal ? "text" : "password"}
                    value={key}
                    onChange={(event) => setKey(event.target.value)}
                    placeholder=" "
                    autoFocus
                    autoComplete="off"
                    spellCheck="false"
                    aria-label="Admin key"
                  />
                  <span className="vela-field__label">Admin key</span>
                </label>
                <span className="vela-field__trailing">
                  <button
                    type="button"
                    className="vela-iconbtn vela-iconbtn--sm"
                    aria-label={reveal ? "Hide admin key" : "Show admin key"}
                    onClick={() => setReveal((current) => !current)}
                  >
                    <Icon name={reveal ? "eye" : "eye-off"} />
                  </button>
                </span>
              </div>

              {error && <ErrorNote>{error}</ErrorNote>}

              <button
                type="submit"
                disabled={busy || key.trim() === ""}
                className="vela-btn vela-btn--filled signin-submit"
              >
                <span>{busy ? "Checking…" : "Sign in"}</span>
                <Icon name="arrow-right" />
              </button>
            </form>

            <hr className="vela-divider signin-divider" />
            <p className="vela-body-small signin-hint">
              The key is verified against{" "}
              <code className="vela-mono">/api/admin/status</code> before it is
              stored in this browser.
            </p>
          </article>

          <footer className="vela-body-small vela-muted signin-auth__footer">
            Admin API · v1
          </footer>
        </div>
      </section>
    </main>
  );
}
