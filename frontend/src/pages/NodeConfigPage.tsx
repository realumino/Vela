/**
 * Authored vs rendered config for one node, with prebuilt documents.
 *
 * WHY the editor starts from the authored document: a preset is a merge into
 * what the node already has, and an editor that starts blank would make the
 * admin paste the document first. The read-only pane keeps the saved
 * version visible while the editor holds the draft.
 *
 * WHY the base skeleton and the presets come from the API: the REALITY
 * fragment, the geo-block rules, and the WARP registration are one
 * implementation on the plane (tested there and reused by scripts), and the
 * dialog only collects the fields the server describes.
 *
 * WHY maintenance and node state live in this tab's rail: they are facts
 * about the document the node is running, and the design keeps the header
 * strip to identity and liveness.
 */
import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router";
import type { FormEvent } from "react";

import {
  getNodeConfig,
  getNodePresets,
  getNodeRuntime,
  putNodeConfig,
  updateNodeGeodata,
} from "../api";
import Badge from "../components/Badge";
import ConfirmButton from "../components/ConfirmButton";
import ErrorNote from "../components/ErrorNote";
import HashChip from "../components/HashChip";
import Icon from "../components/icons";
import PresetDialog from "../components/PresetDialog";
import { relativeTime, shortHash } from "../lib/format";
import type { NodeRuntimeOut, PresetCatalogOut } from "../types";
import type { NodeOutletContext } from "./NodeLayout";

interface Notice {
  ok: boolean;
  text: string;
}

/** WHAT: the editor's document, or null for "start from the base skeleton". */
function parseEditor(text: string): {
  config: Record<string, unknown> | null;
  error: string | null;
} {
  if (text.trim() === "") {
    return { config: null, error: null };
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { config: null, error: "The document must be a JSON object." };
    }
    return { config: parsed as Record<string, unknown>, error: null };
  } catch {
    return { config: null, error: "Invalid JSON — check the syntax." };
  }
}

export default function NodeConfigPage() {
  const { nodeId, reload, node, sync } = useOutletContext<NodeOutletContext>();
  const [authored, setAuthored] = useState<unknown>(undefined);
  const [runtime, setRuntime] = useState<NodeRuntimeOut | null | undefined>(
    undefined,
  );
  const [catalog, setCatalog] = useState<PresetCatalogOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [presetOpen, setPresetOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [authoredResult, runtimeResult, presetResult] = await Promise.all([
      getNodeConfig(nodeId),
      getNodeRuntime(nodeId),
      getNodePresets(nodeId),
    ]);
    if (authoredResult.error && authoredResult.status !== 404) {
      setError(authoredResult.error);
      return;
    }
    if (runtimeResult.error && runtimeResult.status !== 404) {
      setError(runtimeResult.error);
      return;
    }
    if (presetResult.error) {
      setError(presetResult.error);
      return;
    }
    setError(null);
    const document = authoredResult.data ?? null;
    setAuthored(document);
    setText(document === null ? "" : JSON.stringify(document, null, 2));
    setRuntime(runtimeResult.data ?? null);
    setCatalog(presetResult.data);
  }, [nodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseEditor(text);
    if (parsed.error !== null) {
      setNotice({ ok: false, text: parsed.error });
      return;
    }
    if (parsed.config === null) {
      setNotice({ ok: false, text: "Nothing to save — the document is empty." });
      return;
    }
    setBusy(true);
    setNotice(null);
    const result = await putNodeConfig(nodeId, parsed.config);
    setBusy(false);
    if (result.error) {
      setNotice({ ok: false, text: `Save failed: ${result.error}` });
      return;
    }
    setNotice({
      ok: true,
      text: "Saved — the node applies it on its next heartbeat.",
    });
    await load();
    await reload();
  };

  /** WHAT: fill the editor with one document (base skeleton or preset). */
  const fill = (document: Record<string, unknown>, message: string) => {
    setText(JSON.stringify(document, null, 2));
    setNotice({ ok: true, text: message });
  };

  const openPreset = (presetId: string) => {
    const parsed = parseEditor(text);
    if (parsed.error !== null) {
      setNotice({ ok: false, text: parsed.error });
      return;
    }
    setPresetOpen(presetId);
  };

  const activePreset =
    catalog?.presets.find((preset) => preset.id === presetOpen) ?? null;

  return (
    <>
      <div className="nodec-grid">
        <div className="nodec-main">
          {error && <ErrorNote>{error}</ErrorNote>}

          <form onSubmit={save} className="vela-card">
            <div className="vela-card__head">
              <h2 className="vela-card__title">Config document</h2>
              <span className="vela-card__meta">
                Local tags only — a qualified name is rejected, not rewritten.
              </span>
            </div>
            <div className="vela-card__body">
              <div className="vela-field vela-field--filled nodec-field">
                <textarea
                  className="vela-field__input vela-field__textarea vela-field__input--mono nodec-editor"
                  id="config-json"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  spellCheck={false}
                  aria-label="Config JSON"
                />
              </div>
              <p className="nodec-support">
                The authored document: inbounds, outbounds and routing. The
                plane adds clients, keys and per-user rules when it renders.
              </p>
              {notice ? (
                <div
                  className={`vela-banner vela-banner--${notice.ok ? "success" : "error"} mt-3`}
                >
                  <Icon name={notice.ok ? "check" : "alert-triangle"} />
                  <span>{notice.text}</span>
                </div>
              ) : authored === null ? (
                <p className="nodec-support">
                  This node has no config yet — start from the base config, add a
                  preset, then save.
                </p>
              ) : null}
            </div>
            <div className="vela-card__foot nodec-editorfoot">
              <button
                type="button"
                className="vela-btn vela-btn--text"
                onClick={() => {
                  const document = authored ?? null;
                  setText(document === null ? "" : JSON.stringify(document, null, 2));
                  setNotice({ ok: true, text: "Editor reloaded from the saved config." });
                }}
              >
                Reload saved
              </button>
              {catalog && (
                <ConfirmButton
                  className="vela-btn vela-btn--outlined"
                  message="Replace the editor's content with the base skeleton (one BLOCK blackhole outbound)? Nothing is saved until you press Save config."
                  onConfirm={() =>
                    fill(catalog.base, "Base skeleton loaded — add presets, then save.")
                  }
                >
                  Base config
                </ConfirmButton>
              )}
              <button
                type="submit"
                className="vela-btn vela-btn--filled"
                disabled={busy || text.trim() === ""}
              >
                {busy ? "Saving…" : "Save config"}
              </button>
            </div>
          </form>

          <div className="nodec-pair">
            <section className="vela-card">
              <div className="vela-card__head">
                <h2 className="vela-card__title">Authored config</h2>
                <span className="vela-card__meta">saved document</span>
              </div>
              {authored === undefined ? (
                <div className="vela-card__body">
                  <span className="vela-body-small vela-muted">Loading…</span>
                </div>
              ) : authored === null ? (
                <div className="vela-card__body">
                  <span className="vela-body-small vela-muted">
                    No config loaded yet.
                  </span>
                </div>
              ) : (
                <pre className="vela-code nodec-mini">
                  {JSON.stringify(authored, null, 2)}
                </pre>
              )}
            </section>
            <section className="vela-card">
              <div className="vela-card__head">
                <h2 className="vela-card__title">Rendered config</h2>
                {runtime && (
                  <span className="vela-card__meta">
                    {`hash ${shortHash(runtime.hash)} — what the node runs`}
                  </span>
                )}
              </div>
              {runtime === undefined ? (
                <div className="vela-card__body">
                  <span className="vela-body-small vela-muted">Loading…</span>
                </div>
              ) : runtime === null ? (
                <div className="vela-card__body">
                  <span className="vela-body-small vela-muted">
                    Not renderable yet — no config, or the last render failed.
                  </span>
                </div>
              ) : (
                <pre className="vela-code nodec-mini">
                  {JSON.stringify(runtime.config, null, 2)}
                </pre>
              )}
            </section>
          </div>

          {runtime && runtime.warnings.length > 0 && (
            <div className="vela-banner vela-banner--warning">
              <Icon name="alert-triangle" />
              <span>
                {runtime.warnings.map((warning) => (
                  <span key={warning} className="vela-stack">
                    {warning}
                  </span>
                ))}
              </span>
            </div>
          )}
        </div>

        <aside className="nodec-rail" aria-label="Node controls and state">
          <section className="vela-card">
            <div className="vela-card__head">
              <h2 className="vela-card__title">Presets</h2>
            </div>
            <div className="vela-card__body vela-card__body--flush">
              {catalog === null ? (
                <div className="vela-card__body">
                  <span className="vela-body-small vela-muted">
                    Loading presets…
                  </span>
                </div>
              ) : (
                catalog.presets.map((preset) => (
                  <div key={preset.id} className="vela-preset">
                    <div className="vela-preset__text">
                      <span className="vela-preset__name">{preset.label}</span>
                      <span className="vela-preset__desc">{preset.summary}</span>
                    </div>
                    <button
                      type="button"
                      className="vela-btn vela-btn--text vela-btn--sm nodec-presetbutton"
                      onClick={() => openPreset(preset.id)}
                    >
                      Apply
                    </button>
                  </div>
                ))
              )}
            </div>
            <p className="vela-card__note">
              A preset merges a fragment into the editor&apos;s document; nothing
              is saved until you press Save config.
            </p>
          </section>

          <Maintenance nodeId={nodeId} sync={sync} onChanged={() => void reload()} />

          <section className="vela-card">
            <div className="vela-card__head">
              <h2 className="vela-card__title">Node state</h2>
            </div>
            <div className="vela-card__body">
              <dl className="vela-kv">
                <div>
                  <dt>Agent</dt>
                  <dd>
                    <span className="vela-mono">
                      {sync?.agent_version ?? "—"}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Applied hash</dt>
                  <dd>
                    <HashChip hash={sync?.applied_hash ?? null} label="applied" />
                  </dd>
                </div>
                <div>
                  <dt>Desired hash</dt>
                  <dd>
                    <HashChip hash={sync?.desired_hash ?? null} label="desired" />
                  </dd>
                </div>
                <div>
                  <dt>nginx</dt>
                  <dd>
                    {sync?.nginx_ok === null || sync?.nginx_ok === undefined ? (
                      <span className="vela-muted">—</span>
                    ) : sync.nginx_ok === 1 ? (
                      <Badge tone="ok">ok</Badge>
                    ) : (
                      <Badge tone="bad">failed</Badge>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Certificate</dt>
                  <dd>{node.cert_environment}</dd>
                </div>
                <div>
                  <dt>Last error</dt>
                  <dd>
                    {sync?.last_error ? (
                      <span className="vela-body-small text-[var(--vela-state-error)]">
                        {sync.last_error}
                      </span>
                    ) : (
                      <span className="vela-muted">—</span>
                    )}
                  </dd>
                </div>
              </dl>
            </div>
          </section>
        </aside>
      </div>

      {activePreset && catalog && (
        <PresetDialog
          nodeId={nodeId}
          preset={activePreset}
          document={parseEditor(text).config}
          onClose={() => setPresetOpen(null)}
          onFill={(json) => {
            setText(json);
            setNotice({
              ok: true,
              text: "Preset merged — review the document, then press Save config.",
            });
          }}
        />
      )}
    </>
  );
}

/**
 * The node's maintenance control: refresh Geodata.
 *
 * WHY confirmation before the request: the action replaces files on a live
 * host and restarts Xray, so the button that records the request is the
 * operator's sign-off. The node still does the download and its own
 * rollback; the panel only shows what it reported. Xray itself belongs to
 * the node image — see the action list for what the node last reported.
 */
function Maintenance({
  nodeId,
  sync,
  onChanged,
}: {
  nodeId: string;
  sync: NodeOutletContext["sync"];
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (request: () => Promise<{ error: string | null }>) => {
    setBusy(true);
    setError(null);
    const result = await request();
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    onChanged();
  };

  const actions = sync?.actions ?? [];
  return (
    <section className="vela-card">
      <div className="vela-card__head">
        <h2 className="vela-card__title">Maintenance</h2>
      </div>
      <div className="vela-card__body vela-card__body--flush">
        <div className="vela-maintrow">
          <div className="vela-maintrow__text">
            <span className="vela-title-small">Geodata</span>
            <span className="vela-mono nodec-maintvalue">
              {sync?.geodata_version ?? "—"}
            </span>
          </div>
          <ConfirmButton
            className="vela-btn vela-btn--outlined vela-btn--sm"
            disabled={busy}
            message={`Ask ${nodeId} to download the latest GeoIP/GeoSite data? Xray restarts to load it, and the previous files are restored if it does not stay up.`}
            onConfirm={() => void run(() => updateNodeGeodata(nodeId))}
          >
            Refresh geodata
          </ConfirmButton>
        </div>
        {actions.map((action) => (
          <div key={action.action} className="vela-maintrow">
            <div className="vela-maintrow__text">
              <span className="vela-mono">
                {action.action}
                {action.target && ` → ${action.target}`}
              </span>
              <span className="vela-body-small vela-muted">
                {action.state === "pending"
                  ? "next heartbeat"
                  : relativeTime(action.finished_at)}
              </span>
              {action.state === "failed" && action.message && (
                <span className="vela-body-small text-[var(--vela-state-error)]">
                  {action.message}
                </span>
              )}
            </div>
            {action.state === "pending" && <Badge tone="warn">pending</Badge>}
            {action.state === "ok" && <Badge tone="ok">ok</Badge>}
            {action.state === "failed" && <Badge tone="bad">failed</Badge>}
          </div>
        ))}
        {error && (
          <div className="vela-card__body">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
      </div>
    </section>
  );
}
