/**
 * The sign-in gate: one admin key, one input, centred in the viewport.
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
import { usePageTitle } from "../lib/usePageTitle";
import Field from "../components/Field";
import Icon, { BrandMark } from "../components/icons";
import ThemeToggle from "../components/ThemeToggle";

export default function LoginPage({ onLogin }: { onLogin: () => void }) {
  usePageTitle("Sign in");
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
      setError("Incorrect admin key.");
    }
  }

  return (
    <div className="login-wrap">
      <ThemeToggle className="login-theme" />
      <div className="login-card">
        <BrandMark />
        <h1>Vela</h1>
        <p className="login-sub">Sign in with an admin key.</p>
        <form onSubmit={submit} noValidate>
          <Field label="Admin key" htmlFor="login-key" error={error ?? undefined}>
            <div style={{ position: "relative" }}>
              <input
                id="login-key"
                className={`input input-mono${error ? " is-invalid" : ""}`}
                type={reveal ? "text" : "password"}
                value={key}
                onChange={(event) => setKey(event.target.value)}
                placeholder="velak_······"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                style={{ paddingRight: 36 }}
              />
              <button
                type="button"
                className="btn-icon"
                style={{
                  position: "absolute",
                  right: 4,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 28,
                  height: 28,
                }}
                aria-label={reveal ? "Hide admin key" : "Show admin key"}
                onClick={() => setReveal((current) => !current)}
              >
                <Icon name={reveal ? "eye" : "eye-off"} />
              </button>
            </div>
          </Field>
          <button
            type="submit"
            disabled={busy || key.trim() === ""}
            className="btn btn-primary btn-lg btn-block"
          >
            {busy ? "Checking…" : "Sign in"}
          </button>
        </form>
        <div className="login-foot">
          <p className="mono dim">key verified against /api/admin/status before it is stored</p>
        </div>
      </div>
    </div>
  );
}
