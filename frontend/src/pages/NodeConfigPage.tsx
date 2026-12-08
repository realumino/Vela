/**
 * The node configuration tab: the authored JSON editor, the rendered
 * runtime view, the endpoint registry, and the preset rail.
 *
 * WHY the editor starts from the authored document: a preset is a merge
 * into what the node already has, and an editor that starts blank would
 * make the admin paste the document first. The runtime pane shows what
 * the plane actually renders from the saved version.
 *
 * WHY the base skeleton and the presets come from the API: the REALITY
 * fragment, the geo-block rules, and the WARP registration are one
 * implementation on the plane (tested there and reused by scripts), and
 * the dialog only collects the fields the server describes.
 *
 * WHY the registry lives here: after renaming a tag in the JSON, its row
 * must be rebound to keep user access, REALITY keys and link variants
 * attached — the registry is where that rebinding happens.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router";

import {
  getNodeConfig,
  getNodeInbounds,
  getNodeOutbounds,
  getNodePresets,
  getNodeRuntime,
  putNodeConfig,
  updateNodeInbound,
  updateNodeOutbound,
} from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Modal from "../components/Modal";
import PresetDialog from "../components/PresetDialog";
import { shortHash } from "../lib/format";
import { toast } from "../lib/toast";
import { usePageTitle } from "../lib/usePageTitle";
import type { InboundOut, NodeRuntimeOut, OutboundOut, PresetCatalogOut } from "../types";
import type { NodeOutletContext } from "./NodeLayout";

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
  const { nodeId, reload, node } = useOutletContext<NodeOutletContext>();
  usePageTitle(`${node.label} · configuration`);
  const [authored, setAuthored] = useState<unknown>(undefined);
  const [runtime, setRuntime] = useState<NodeRuntimeOut | null | undefined>(undefined);
  const [catalog, setCatalog] = useState<PresetCatalogOut | null>(null);
  const [inbounds, setInbounds] = useState<InboundOut[]>([]);
  const [outbounds, setOutbounds] = useState<OutboundOut[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [savedText, setSavedText] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<"authored" | "runtime">("authored");
  const [presetOpen, setPresetOpen] = useState<string | null>(null);
  const [baseOpen, setBaseOpen] = useState(false);
  const [renaming, setRenaming] = useState<{ kind: "inbound" | "outbound"; endpoint: InboundOut | OutboundOut } | null>(null);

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
    const pretty = document === null ? "" : JSON.stringify(document, null, 2);
    setText(pretty);
    setSavedText(pretty);
    setSaveError(null);
    setRuntime(runtimeResult.data ?? null);
    setCatalog(presetResult.data);
    if (document !== null) {
      const [inboundResult, outboundResult] = await Promise.all([
        getNodeInbounds(nodeId),
        getNodeOutbounds(nodeId),
      ]);
      setInbounds(inboundResult.data ?? []);
      setOutbounds(outboundResult.data ?? []);
    } else {
      setInbounds([]);
      setOutbounds([]);
    }
  }, [nodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = text !== savedText;

  const save = async () => {
    const parsed = parseEditor(text);
    if (parsed.error !== null) {
      setSaveError(parsed.error);
      return;
    }
    if (parsed.config === null) {
      setSaveError("Nothing to save — the document is empty.");
      return;
    }
    setBusy(true);
    setSaveError(null);
    const result = await putNodeConfig(nodeId, parsed.config);
    setBusy(false);
    if (result.error) {
      setSaveError(result.error);
      toast("bad", "The plane rejected this document", "The last saved config stays in effect");
      return;
    }
    toast("ok", "Config saved", "The node applies it on its next heartbeat");
    await load();
    await reload();
  };

  /** WHAT: fill the editor with one document (base skeleton or preset). */
  const fill = (document: Record<string, unknown>, message: string) => {
    setText(JSON.stringify(document, null, 2));
    toast("info", message, "Merge presets, then press Save config");
  };

  const openPreset = (presetId: string) => {
    const parsed = parseEditor(text);
    if (parsed.error !== null) {
      setSaveError(parsed.error);
      return;
    }
    setPresetOpen(presetId);
  };

  const activePreset = catalog?.presets.find((preset) => preset.id === presetOpen) ?? null;
  const hasConfig = authored !== null && authored !== undefined;

  return (
    <div className="split node-config-layout">
      <div className="stack">
        {error && <ErrorNote>{error}</ErrorNote>}

        {authored === undefined ? (
          <div className="card">
            <div className="card-body" style={{ padding: "14px 18px 18px" }}>
              <div className="skel skel-row" />
              <div className="skel skel-row" />
            </div>
          </div>
        ) : !hasConfig ? (
          <>
            <div className="card">
              <EmptyState
                icon="terminal"
                title="No config yet"
                body="Start from the base config (no inbounds, one BLOCK outbound, no routing rules), then merge a preset."
                action={
                  catalog && (
                    <button
                      className="btn btn-primary"
                      type="button"
                      onClick={() => fill(catalog.base, "Base config in the editor")}
                    >
                      <Icon name="plus" />
                      Write base config
                    </button>
                  )
                }
              />
            </div>
            <div className="note note-neutral">
              <Icon name="info" />
              <div className="body">The node tests a new config before applying it and keeps the running one if the test fails.</div>
            </div>
          </>
        ) : (
          <>
            <div className="row" style={{ gap: 10 }}>
              <div className="seg" role="group" aria-label="Config view">
                <button type="button" aria-pressed={view === "authored"} onClick={() => setView("authored")}>
                  Authored
                </button>
                <button type="button" aria-pressed={view === "runtime"} onClick={() => setView("runtime")}>
                  Rendered runtime
                </button>
              </div>
              <span className="spacer" />
              <button className="btn btn-ghost" type="button" onClick={() => setBaseOpen(true)}>
                Base config…
              </button>
            </div>

            {view === "authored" ? (
              <>
                <div className="card">
                  <JsonEditor value={text} onChange={setText} />
                  <div className="editor-foot">
                    <Icon name="doc" style={{ width: 13, height: 13, color: "var(--fg-4)" }} />
                    <span>{dirty ? "Unsaved changes" : "Authored config · JSON"}</span>
                    <span className="spacer" />
                    <button className="btn btn-sm" type="button" hidden={!dirty} onClick={() => setText(savedText)}>
                      Discard
                    </button>
                    <button
                      className="btn btn-primary btn-sm"
                      type="button"
                      disabled={!dirty || busy}
                      onClick={() => void save()}
                    >
                      {busy ? "Saving…" : "Save config"}
                    </button>
                  </div>
                </div>
                {saveError && (
                  <div className="note note-danger">
                    <Icon name="alert" />
                    <div className="body">
                      <strong className="ttl">The plane rejected this document</strong>
                      <div className="codeblock mt-8" style={{ maxHeight: 120 }}>
                        <pre>{saveError}</pre>
                      </div>
                      <div className="mt-4" style={{ fontSize: 12, opacity: 0.85 }}>
                        The last saved config stays in effect.
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="card">
                <div className="card-head">
                  <span className="title">Runtime config</span>
                  <span className="sub">rendered from the saved config</span>
                  <div className="end">
                    <span className="hashchip">{runtime ? shortHash(runtime.hash) : "—"}</span>
                  </div>
                </div>
                {runtime ? (
                  <div style={{ padding: "0 18px 16px" }}>
                    <div className="codeblock" style={{ maxHeight: 420 }}>
                      <pre>{JSON.stringify(runtime.config, null, 2)}</pre>
                    </div>
                    <div className="note note-neutral mt-12">
                      <Icon name="info" />
                      <div className="body">
                        Rendering adds to the authored config: qualified tags (
                        <span className="mono">{`${node.id}-reality`}</span>), a VLESS client per user as{" "}
                        <span className="mono">username@exit</span>, REALITY keys and routing rules for each user's exit.
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="card-body">
                    <p className="small-2 muted">Not renderable yet — no config, or the last render failed.</p>
                  </div>
                )}
              </div>
            )}

            <div className="card">
              <div className="card-head">
                <span className="title">Endpoint registry</span>
                <span className="sub">inbounds and outbounds in the saved config</span>
              </div>
              <div className="card-body" style={{ display: "grid", gap: 16, paddingTop: 12 }}>
                <div>
                  <div className="eyebrow" style={{ marginBottom: 8 }}>
                    Inbounds
                  </div>
                  <div className="reg">
                    {inbounds.map((endpoint) => (
                      <button
                        key={endpoint.id}
                        type="button"
                        className="reg-chip editable"
                        title="Rename or rebind"
                        onClick={() => setRenaming({ kind: "inbound", endpoint })}
                      >
                        <span className="tag">{endpoint.tag}</span>
                        <span className="meta">{`${endpoint.protocol}/${endpoint.network}`}</span>
                        {endpoint.security === "reality" && <Icon name="shield" className="ic" />}
                      </button>
                    ))}
                    {inbounds.length === 0 && <span className="small-2 muted">No inbounds in the saved config.</span>}
                  </div>
                </div>
                <div>
                  <div className="eyebrow" style={{ marginBottom: 8 }}>
                    Outbounds
                  </div>
                  <div className="reg">
                    {outbounds.map((endpoint) =>
                      endpoint.kind === "block" ? (
                        <span key={endpoint.id} className="reg-chip blocked" title="Blackhole route">
                          <span className="tag">{endpoint.tag}</span>
                          <span className="meta">blackhole · default route</span>
                          <Icon name="lock" className="ic" />
                        </span>
                      ) : (
                        <button
                          key={endpoint.id}
                          type="button"
                          className="reg-chip editable"
                          title="Rename or rebind"
                          onClick={() => setRenaming({ kind: "outbound", endpoint })}
                        >
                          <span className="tag">{endpoint.tag}</span>
                          <span className="meta">{endpoint.kind}</span>
                        </button>
                      ),
                    )}
                    {outbounds.length === 0 && <span className="small-2 muted">No outbounds in the saved config.</span>}
                  </div>
                </div>
              </div>
              <div className="card-foot">
                After renaming a tag in the JSON, rebind its row here to keep user access, REALITY keys and link variants
                attached.
              </div>
            </div>
          </>
        )}
      </div>

      <div className="stack">
        <div>
          <div className="eyebrow" style={{ marginBottom: 10 }}>
            Presets
          </div>
          <div className="stack-8">
            {catalog === null ? (
              <div className="card">
                <div className="card-body" style={{ padding: 14 }}>
                  <span className="small-2 muted">Loading presets…</span>
                </div>
              </div>
            ) : (
              catalog.presets.map((preset) => (
                <div className="card" key={preset.id}>
                  <div className="card-body" style={{ padding: "13px 14px" }}>
                    <div className="row" style={{ alignItems: "flex-start" }}>
                      <div className="grow">
                        <div className="small" style={{ fontWeight: 600 }}>
                          {preset.label}
                        </div>
                        <div className="muted mt-4" style={{ fontSize: 14, lineHeight: 1.5 }}>
                          {preset.summary}
                        </div>
                      </div>
                    </div>
                    <div className="mt-12 row" style={{ justifyContent: "flex-end" }}>
                      <button className="btn btn-secondary btn-sm" type="button" onClick={() => openPreset(preset.id)}>
                        Apply preset
                        <Icon name="chev-r" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {activePreset && catalog && (
        <PresetDialog
          nodeId={nodeId}
          preset={activePreset}
          document={parseEditor(text).config}
          onClose={() => setPresetOpen(null)}
          onFill={(json) => {
            setText(json);
            toast("ok", "Merged into the editor", "Press Save config to apply");
          }}
        />
      )}

      {baseOpen && catalog && (
        <ConfirmDialog
          title="Reset to base config?"
          body="Replaces the editor contents with the base config (no inbounds, one BLOCK outbound)."
          confirmLabel="Reset editor"
          onClose={() => setBaseOpen(false)}
          onConfirm={() => {
            setBaseOpen(false);
            fill(catalog.base, "Base config in the editor");
          }}
        />
      )}

      {renaming && (
        <RenameEndpointDialog
          nodeId={nodeId}
          kind={renaming.kind}
          endpoint={renaming.endpoint}
          onClose={() => setRenaming(null)}
          onSaved={async () => {
            setRenaming(null);
            toast("ok", "Registry updated");
            await load();
          }}
        />
      )}
    </div>
  );
}

/** The design's code editor: line-number gutter plus a synced textarea. */
function JsonEditor({ value, onChange }: { value: string; onChange: (text: string) => void }) {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const lines = value.split("\n").length;

  return (
    <div className="editor">
      <div className="gutter" ref={gutterRef} aria-hidden="true">
        {Array.from({ length: lines }, (_, index) => (
          <div key={index}>{index + 1}</div>
        ))}
      </div>
      <textarea
        ref={taRef}
        value={value}
        spellCheck={false}
        autoComplete="off"
        aria-label="Authored config JSON"
        onChange={(event) => onChange(event.target.value)}
        onScroll={() => {
          if (gutterRef.current && taRef.current) {
            gutterRef.current.scrollTop = taRef.current.scrollTop;
          }
        }}
      />
    </div>
  );
}

/** Rename or rebind one registry row (PATCH on the inbound/outbound). */
function RenameEndpointDialog({
  nodeId,
  kind,
  endpoint,
  onClose,
  onSaved,
}: {
  nodeId: string;
  kind: "inbound" | "outbound";
  endpoint: InboundOut | OutboundOut;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [tag, setTag] = useState(endpoint.tag);
  const [label, setLabel] = useState(endpoint.label ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!tag.trim()) {
      setError("Enter a tag");
      return;
    }
    setBusy(true);
    const body = { tag: tag.trim(), label: label.trim() };
    const result =
      kind === "inbound"
        ? await updateNodeInbound(nodeId, endpoint.id, body)
        : await updateNodeOutbound(nodeId, endpoint.id, body);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    await onSaved();
  };

  return (
    <Modal
      title="Rename or rebind"
      width={470}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void save()}>
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Tag in the authored config" htmlFor="re-tag" error={error ?? undefined}>
          <input
            id="re-tag"
            className={`input input-mono${error ? " is-invalid" : ""}`}
            value={tag}
            spellCheck={false}
            onChange={(event) => setTag(event.target.value)}
          />
          <span className="help">The tag used in the authored config.</span>
        </Field>
        <Field label="Display label" htmlFor="re-label">
          <input id="re-label" className="input" value={label} onChange={(event) => setLabel(event.target.value)} />
          <span className="help">
            Shown in lists and as <span className="mono">{kind === "inbound" ? "{inbound}" : "{outbound}"}</span> in naming
            templates.
          </span>
        </Field>
      </div>
    </Modal>
  );
}
