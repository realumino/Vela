/**
 * The node's Links tab: one card per inbound with its link variants.
 *
 * WHY variants and not profiles: every inbound is managed the same way,
 * whether or not it carries extra settings. The inbound's label is the
 * name of its default link; extra views (CDN fronting, another port) are
 * variants attached to the same registry id.
 *
 * WHY nothing here touches the runtime config: links are a client-side
 * view over an existing inbound. A rename or a variant changes generated
 * URIs only, so no node has to re-render or restart. Registry edits
 * (rename, rebind, delete) live in the Configuration tab.
 */
import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router";

import { createInboundLink, deleteInboundLink, getNodeInbounds, listInboundLinks, updateInboundLink } from "../api";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Modal from "../components/Modal";
import { toast } from "../lib/toast";
import { usePageTitle } from "../lib/usePageTitle";
import { fmtTimestamp } from "../lib/format";
import type { InboundLinkIn, InboundLinkOut, InboundOut } from "../types";
import type { NodeOutletContext } from "./NodeLayout";

/** The override keys the plane accepts on a link. */
const OVERRIDE_KEYS = [
  "address",
  "alpn",
  "fp",
  "host",
  "mode",
  "path",
  "port",
  "security",
  "serviceName",
  "sni",
] as const;

export default function NodeLinksPage() {
  const { nodeId, node, reload } = useOutletContext<NodeOutletContext>();
  usePageTitle(`${node.label} · links`);
  const [inbounds, setInbounds] = useState<InboundOut[] | null | undefined>(undefined);
  const [links, setLinks] = useState<InboundLinkOut[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [variant, setVariant] = useState<{
    mode: "create" | "edit";
    initial?: InboundLinkOut;
    inboundId?: string;
  } | null>(null);

  const load = useCallback(async () => {
    const [inboundResult, linkResult] = await Promise.all([
      getNodeInbounds(nodeId),
      listInboundLinks(nodeId),
    ]);
    if (inboundResult.status === 503) {
      setInbounds(null);
      setError(null);
      return;
    }
    if (inboundResult.error) {
      setError(inboundResult.error);
      return;
    }
    if (linkResult.error) {
      setError(linkResult.error);
      return;
    }
    setError(null);
    setInbounds(inboundResult.data ?? []);
    setLinks(linkResult.data ?? []);
  }, [nodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const afterMutation = async () => {
    await load();
    await reload();
  };

  return (
    <div className="stack">
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="note note-neutral">
        <Icon name="link" />
        <div className="body">A variant changes what clients dial: address, port, SNI, fingerprint or CDN front.</div>
      </div>

      {inbounds === undefined ? (
        <div className="card">
          <div className="card-body" style={{ padding: "14px 18px 18px" }}>
            <div className="skel skel-row" />
            <div className="skel skel-row" />
          </div>
        </div>
      ) : inbounds === null ? (
        <div className="card">
          <EmptyState
            icon="link"
            title="No inbounds yet"
            body="This node has no config, so it has no inbounds to manage."
          />
        </div>
      ) : inbounds.length === 0 ? (
        <div className="card">
          <EmptyState icon="link" title="No inbounds" body="The saved config declares no inbounds." />
        </div>
      ) : (
        inbounds.map((inbound) => {
          const inboundLinks = links.filter((link) => link.inbound_id === inbound.id);
          return (
            <div className="card" key={inbound.id}>
              <div className="card-head">
                <span className="title mono" style={{ fontSize: 12.5 }}>
                  {inbound.tag}
                </span>
                <span className="pill pill-plain">{`${inbound.protocol || "?"}/${inbound.network || "?"}`}</span>
                {inbound.security === "reality" && (
                  <span className="pill pill-outline">
                    <Icon name="shield" className="ic" />
                    REALITY
                  </span>
                )}
                <div className="end">
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    onClick={() => setVariant({ mode: "create", inboundId: inbound.id })}
                  >
                    <Icon name="plus" />
                    Add variant
                  </button>
                </div>
              </div>
              <div className="scroll-x">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th style={{ width: 120 }}>View</th>
                      <th>Label &amp; overrides</th>
                      <th>Created</th>
                      <th className="ta-r">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <span className="pill pill-outline">default</span>
                      </td>
                      <td>
                        <span className="small muted">The inbound's URI as rendered by the plane.</span>
                      </td>
                      <td className="cell-mono">—</td>
                      <td className="ta-r">
                        <span className="dim small-2">always available</span>
                      </td>
                    </tr>
                    {inboundLinks.map((link) => (
                      <tr key={link.id}>
                        <td>
                          <span className="pill pill-plain mono" style={{ fontSize: 12 }}>
                            {link.id}
                          </span>
                        </td>
                        <td>
                          <div className="cell-main">{link.label}</div>
                          <div className="row wrap mt-4" style={{ gap: 5 }}>
                            {Object.entries(link.overrides).map(([key, value]) => (
                              <span className="reg-chip" key={key} style={{ padding: "3px 8px" }}>
                                <span className="tag" style={{ fontSize: 12 }}>
                                  {key}
                                </span>
                                <span className="meta" style={{ fontSize: 12 }}>
                                  {String(value)}
                                </span>
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="cell-mono">{fmtTimestamp(link.created_at)}</td>
                        <td className="ta-r">
                          <div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                            <button
                              type="button"
                              className="copybtn"
                              aria-label={`Edit variant ${link.id}`}
                              onClick={() => setVariant({ mode: "edit", initial: link })}
                            >
                              <Icon name="edit" />
                            </button>
                            <button
                              type="button"
                              className="copybtn"
                              style={{ color: "var(--danger-fg)" }}
                              aria-label={`Delete variant ${link.id}`}
                              onClick={() => {
                                void deleteInboundLink(nodeId, link.id).then((result) => {
                                  if (result.error) {
                                    toast("bad", "Variant not deleted", result.error);
                                    return;
                                  }
                                  toast("ok", "Variant deleted");
                                  void afterMutation();
                                });
                              }}
                            >
                              <Icon name="trash" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {inboundLinks.length === 0 && (
                      <tr>
                        <td colSpan={4}>
                          <div className="small-2 muted" style={{ padding: "6px 0" }}>
                            No variants. Clients use the default URI.
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })
      )}

      {variant && (
        <VariantDialog
          nodeId={nodeId}
          mode={variant.mode}
          initial={variant.initial}
          initialInboundId={variant.inboundId}
          inbounds={inbounds ?? []}
          onClose={() => setVariant(null)}
          onSaved={async () => {
            setVariant(null);
            toast("ok", variant.mode === "create" ? "Variant added" : "Variant updated");
            await afterMutation();
          }}
        />
      )}
    </div>
  );
}

/**
 * The create/edit dialog for one link variant. Overrides are edited as
 * key rows over the accepted key set, not free JSON — the plane rejects
 * anything else anyway.
 */
function VariantDialog({
  nodeId,
  mode,
  inbounds,
  initial,
  initialInboundId,
  onClose,
  onSaved,
}: {
  nodeId: string;
  mode: "create" | "edit";
  inbounds: InboundOut[];
  initial?: InboundLinkOut;
  initialInboundId?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [id, setId] = useState(initial?.id ?? "");
  const [inboundId, setInboundId] = useState(initial?.inbound_id ?? initialInboundId ?? inbounds[0]?.id ?? "");
  const [label, setLabel] = useState(initial?.label ?? "");
  const [rows, setRows] = useState<Array<{ key: string; value: string }>>(
    Object.entries(initial?.overrides ?? {}).map(([key, value]) => ({ key, value: String(value) })),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const overrides: Record<string, string | number> = {};
    for (const row of rows) {
      if (row.value.trim() === "") continue;
      const numeric = Number(row.value);
      overrides[row.key] = Number.isFinite(numeric) && row.value.trim() !== "" ? numeric : row.value.trim();
    }
    if (!id.trim() && mode === "create") {
      setError("Enter a variant id");
      return;
    }
    const body: Omit<InboundLinkIn, "id"> = {
      inbound_id: inboundId,
      label: label.trim(),
      overrides,
    };
    setBusy(true);
    setError(null);
    const result =
      mode === "create"
        ? await createInboundLink(nodeId, { id: id.trim(), ...body })
        : await updateInboundLink(nodeId, initial!.id, body);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    await onSaved();
  };

  return (
    <Modal
      title={mode === "create" ? "Add variant" : `Edit ${initial?.id}`}
      description="Overrides change what clients dial."
      width={560}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void submit()}>
            {busy ? "Saving…" : mode === "create" ? "Add variant" : "Save changes"}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="form-cols">
          <Field label="Variant id" htmlFor="vr-id" error={error ?? undefined}>
            <input
              id="vr-id"
              className={`input input-mono${error ? " is-invalid" : ""}`}
              value={id}
              placeholder="cdn"
              spellCheck={false}
              disabled={mode === "edit"}
              onChange={(event) => setId(event.target.value)}
            />
            <span className="help">Lowercase letters, digits and hyphens. Permanent.</span>
          </Field>
          <Field label="Inbound" htmlFor="vr-inbound">
            <select
              id="vr-inbound"
              className="select"
              value={inboundId}
              disabled={mode === "edit"}
              onChange={(event) => setInboundId(event.target.value)}
            >
              {inbounds.map((inbound) => (
                <option key={inbound.id} value={inbound.id}>
                  {inbound.tag}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Label" htmlFor="vr-label">
          <input
            id="vr-label"
            className="input"
            value={label}
            placeholder="CDN front"
            onChange={(event) => setLabel(event.target.value)}
          />
          <span className="help">
            Used as <span className="mono">{"{link}"}</span> in naming templates.
          </span>
        </Field>
        <Field label="Overrides">
          <div className="stack-6">
            {rows.map((row, index) => (
              <div className="row" style={{ gap: 8 }} key={index}>
                <select
                  className="select"
                  style={{ maxWidth: 170 }}
                  value={row.key}
                  onChange={(event) =>
                    setRows(rows.map((r, i) => (i === index ? { ...r, key: event.target.value } : r)))
                  }
                  aria-label="Override key"
                >
                  {OVERRIDE_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {key}
                    </option>
                  ))}
                </select>
                <input
                  className="input input-mono"
                  style={{ flex: 1 }}
                  value={row.value}
                  placeholder="value"
                  spellCheck={false}
                  onChange={(event) =>
                    setRows(rows.map((r, i) => (i === index ? { ...r, value: event.target.value } : r)))
                  }
                  aria-label="Override value"
                />
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Remove override"
                  onClick={() => setRows(rows.filter((_, i) => i !== index))}
                >
                  <Icon name="x" />
                </button>
              </div>
            ))}
          </div>
          <div className="row mt-8">
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => setRows([...rows, { key: OVERRIDE_KEYS[0], value: "" }])}
            >
              <Icon name="plus" />
              Add override
            </button>
            <span className="help" style={{ alignSelf: "center" }}>
              {OVERRIDE_KEYS.join(" · ")}
            </span>
          </div>
        </Field>
      </div>
    </Modal>
  );
}
