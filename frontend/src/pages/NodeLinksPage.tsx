/**
 * Inbound link management for one node.
 *
 * WHY this page replaces the old "profiles" tab: every inbound is managed
 * the same way, whether or not it carries extra settings. The inbound's
 * label is the name of its default link; extra views (CDN fronting, another
 * port) are variants attached to the same registry id. Outbounds are listed
 * here too, with the internal attribute that matters — a blackhole is a
 * fallback route, never an exit a user can be assigned.
 *
 * WHY nothing here touches the runtime config: links are a client-side
 * view over an existing inbound. A rename or a variant changes generated
 * URIs only, so no node has to re-render or restart.
 */
import { useCallback, useEffect, useState } from "react";
import { useOutletContext } from "react-router";
import type { FormEvent } from "react";

import {
  createInboundLink,
  deleteInboundLink,
  deleteNodeInbound,
  deleteNodeOutbound,
  getNodeInbounds,
  getNodeOutbounds,
  listInboundLinks,
  updateInboundLink,
  updateNodeInbound,
  updateNodeOutbound,
} from "../api";
import Badge from "../components/Badge";
import ConfirmButton from "../components/ConfirmButton";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import { inputClass, selectClass } from "../components/styles";
import type {
  InboundLinkIn,
  InboundLinkOut,
  InboundOut,
  OutboundOut,
} from "../types";
import type { NodeOutletContext } from "./NodeLayout";

export default function NodeLinksPage() {
  const { nodeId, reload } = useOutletContext<NodeOutletContext>();
  const [inbounds, setInbounds] = useState<InboundOut[] | null | undefined>(undefined);
  const [outbounds, setOutbounds] = useState<OutboundOut[]>([]);
  const [links, setLinks] = useState<InboundLinkOut[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [inboundResult, outboundResult, linkResult] = await Promise.all([
      getNodeInbounds(nodeId),
      getNodeOutbounds(nodeId),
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
    if (outboundResult.error) {
      setError(outboundResult.error);
      return;
    }
    if (linkResult.error) {
      setError(linkResult.error);
      return;
    }
    setError(null);
    setInbounds(inboundResult.data ?? []);
    setOutbounds(outboundResult.data ?? []);
    setLinks(linkResult.data ?? []);
  }, [nodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const afterMutation = async () => {
    await load();
    await reload();
  };

  if (inbounds === undefined) {
    return <EmptyState>Loading links…</EmptyState>;
  }
  if (inbounds === null) {
    return (
      <EmptyState>
        This node has no config, so it has no inbounds to manage.
      </EmptyState>
    );
  }

  return (
    <>
      {error && <ErrorNote>{error}</ErrorNote>}

      <section className="vela-section" aria-labelledby="links-inbounds-title">
        <div className="vela-section__head">
          <h2 className="vela-section__title" id="links-inbounds-title">
            Inbounds
          </h2>
          <p className="vela-section__hint">
            Every inbound is listed; variants add client-facing links without
            changing the runtime config.
          </p>
        </div>

        {inbounds.length === 0 ? (
          <EmptyState>The config declares no inbounds.</EmptyState>
        ) : (
          <div className="vela-card">
            <div className="vela-card__body vela-card__body--flush">
              <div className="vela-tablewrap">
                <table className="vela-table">
                  <thead>
                    <tr>
                      <th scope="col" className="vela-table__first">
                        Name
                      </th>
                      <th scope="col">Tag</th>
                      <th scope="col">Transport</th>
                      <th scope="col">Variants</th>
                      <th scope="col" className="vela-cell--actions">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {inbounds.map((inbound) => (
                      <InboundRows
                        key={inbound.id}
                        nodeId={nodeId}
                        inbound={inbound}
                        allInbounds={inbounds}
                        links={links.filter((link) => link.inbound_id === inbound.id)}
                        onChanged={() => void afterMutation()}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="vela-card__note">
              Renaming an endpoint changes generated links only; the node never
              re-renders for a label change.
            </p>
          </div>
        )}
      </section>

      <section className="vela-section" aria-labelledby="links-outbounds-title">
        <div className="vela-section__head">
          <h2 className="vela-section__title" id="links-outbounds-title">
            Outbounds
          </h2>
          <p className="vela-section__hint">
            One row per exit; BLOCK is the fallback route and is never
            assignable.
          </p>
        </div>

        {outbounds.length === 0 ? (
          <EmptyState>The config declares no outbounds.</EmptyState>
        ) : (
          <div className="vela-card">
            <div className="vela-card__body vela-card__body--flush">
              <div className="vela-tablewrap">
                <table className="vela-table">
                  <thead>
                    <tr>
                      <th scope="col" className="vela-table__first">
                        Name
                      </th>
                      <th scope="col">Tag</th>
                      <th scope="col">Kind</th>
                      <th scope="col" className="vela-cell--actions">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {outbounds.map((outbound) => (
                      <OutboundRow
                        key={outbound.id}
                        endpoint={outbound}
                        onSave={(body) =>
                          updateNodeOutbound(nodeId, outbound.id, body).then(
                            (result) => {
                              if (!result.error) {
                                void afterMutation();
                              }
                              return result.error;
                            },
                          )
                        }
                        onDelete={() =>
                          deleteNodeOutbound(nodeId, outbound.id).then((result) => {
                            if (!result.error) {
                              void afterMutation();
                            }
                            return result.error;
                          })
                        }
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

/**
 * One inbound: its editable row plus a sub-row holding its variants.
 *
 * WHY the sub-row: variants belong to exactly one inbound, and a second
 * table would duplicate the parent identity in every row.
 */
function InboundRows({
  nodeId,
  inbound,
  allInbounds,
  links,
  onChanged,
}: {
  nodeId: string;
  inbound: InboundOut;
  allInbounds: InboundOut[];
  links: InboundLinkOut[];
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editingLink, setEditingLink] = useState<string | null>(null);
  const [label, setLabel] = useState(inbound.label);
  const [tag, setTag] = useState(inbound.tag);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    const result = await updateNodeInbound(nodeId, inbound.id, {
      label: label.trim(),
      tag: tag.trim(),
    });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setEditing(false);
    onChanged();
  };

  return (
    <>
      <tr>
        <td className="vela-table__first">
          {editing ? (
            <input
              className={inputClass}
              style={{ minWidth: 140 }}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              aria-label="Inbound name"
            />
          ) : (
            <div className="vela-stack">
              <span className="vela-title-small">{inbound.label}</span>
              <span className="vela-mono vela-muted">{inbound.id}</span>
            </div>
          )}
        </td>
        <td className="vela-cell--mono">
          {editing ? (
            <input
              className={`${inputClass} vela-field__input--mono`}
              style={{ minWidth: 120 }}
              value={tag}
              onChange={(event) => setTag(event.target.value)}
              aria-label="Inbound tag"
            />
          ) : (
            inbound.tag
          )}
        </td>
        <td>
          {inbound.protocol || "—"} · {inbound.network || "—"} ·{" "}
          {inbound.security || "none"}
        </td>
        <td>
          {links.length} variant{links.length === 1 ? "" : "s"}
        </td>
        <td className="vela-cell--actions">
          <div className="flex flex-wrap items-center justify-end gap-1">
            {editing ? (
              <>
                <button
                  type="button"
                  className="vela-btn vela-btn--filled vela-btn--sm"
                  disabled={busy}
                  onClick={() => void save()}
                >
                  {busy ? "Saving…" : "Save"}
                </button>
                <button
                  type="button"
                  className="vela-btn vela-btn--text vela-btn--sm"
                  onClick={() => {
                    setLabel(inbound.label);
                    setTag(inbound.tag);
                    setError(null);
                    setEditing(false);
                  }}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="vela-btn vela-btn--text vela-btn--sm"
                  onClick={() => setEditing(true)}
                >
                  Edit
                </button>
                <ConfirmButton
                  className="vela-btn vela-btn--text vela-btn--sm vela-btn--danger"
                  message={`Delete "${inbound.id}" from the registry? Only possible when the config no longer declares it and nothing references it.`}
                  onConfirm={() => {
                    void deleteNodeInbound(nodeId, inbound.id).then((result) => {
                      if (result.error) {
                        setError(result.error);
                        return;
                      }
                      onChanged();
                    });
                  }}
                >
                  Delete
                </ConfirmButton>
              </>
            )}
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
        </td>
      </tr>
      <tr className="vela-subrow">
        <td colSpan={5}>
          {links.length > 0 && (
            <div className="mb-2 divide-y divide-[color:var(--vela-outline-variant)]">
              {links.map((link) =>
                editingLink === link.id ? (
                  <VariantForm
                    key={link.id}
                    mode="edit"
                    nodeId={nodeId}
                    inbounds={allInbounds}
                    initial={link}
                    onSaved={() => {
                      setEditingLink(null);
                      onChanged();
                    }}
                    onCancel={() => setEditingLink(null)}
                  />
                ) : (
                  <div
                    key={link.id}
                    className="flex min-w-0 items-start justify-between gap-4 py-3"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="vela-mono vela-muted">{link.id}</span>
                      <span className="vela-title-small">{link.label}</span>
                      <span className="vela-body-small vela-muted">
                        {JSON.stringify(link.overrides)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        className="vela-btn vela-btn--text vela-btn--sm"
                        onClick={() => setEditingLink(link.id)}
                      >
                        Edit
                      </button>
                      <ConfirmButton
                        className="vela-btn vela-btn--text vela-btn--sm vela-btn--danger"
                        message={`Delete variant "${link.id}"? Links for it disappear.`}
                        onConfirm={() => {
                          void deleteInboundLink(nodeId, link.id).then((result) => {
                            if (!result.error) {
                              onChanged();
                            }
                          });
                        }}
                      >
                        Delete
                      </ConfirmButton>
                    </div>
                  </div>
                ),
              )}
            </div>
          )}
          {creating ? (
            <VariantForm
              mode="create"
              nodeId={nodeId}
              inbounds={allInbounds}
              initialInboundId={inbound.id}
              onSaved={() => {
                setCreating(false);
                onChanged();
              }}
              onCancel={() => setCreating(false)}
            />
          ) : (
            <button
              type="button"
              className="vela-btn vela-btn--text vela-btn--sm"
              style={{ paddingLeft: 0 }}
              onClick={() => setCreating(true)}
            >
              <Icon name="plus" />
              Add variant
            </button>
          )}
        </td>
      </tr>
    </>
  );
}

/**
 * One registered outbound: name, tag, kind, and the edit/delete actions.
 *
 * WHY a free-text tag: the tag must match the authored config; the server
 * validates it against the document and refuses a tag another row holds.
 */
function OutboundRow({
  endpoint,
  onSave,
  onDelete,
}: {
  endpoint: OutboundOut;
  onSave: (body: { tag?: string; label?: string }) => Promise<string | null>;
  onDelete: () => Promise<string | null>;
}) {
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(endpoint.label);
  const [tag, setTag] = useState(endpoint.tag);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    const message = await onSave({ label: label.trim(), tag: tag.trim() });
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    setEditing(false);
  };

  return (
    <tr>
      <td className="vela-table__first">
        {editing ? (
          <input
            className={inputClass}
            style={{ minWidth: 140 }}
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            aria-label="Outbound name"
          />
        ) : (
          <div className="vela-stack">
            <span className="vela-title-small">{endpoint.label}</span>
            <span className="vela-mono vela-muted">{endpoint.id}</span>
          </div>
        )}
      </td>
      <td className="vela-cell--mono">
        {editing ? (
          <input
            className={`${inputClass} vela-field__input--mono`}
            style={{ minWidth: 120 }}
            value={tag}
            onChange={(event) => setTag(event.target.value)}
            aria-label="Outbound tag"
          />
        ) : (
          endpoint.tag
        )}
      </td>
      <td>
        {endpoint.kind === "block" ? (
          <Badge tone="idle">not assignable</Badge>
        ) : (
          <Badge tone="ok">{endpoint.kind}</Badge>
        )}
      </td>
      <td className="vela-cell--actions">
        <div className="flex flex-wrap items-center justify-end gap-1">
          {editing ? (
            <>
              <button
                type="button"
                className="vela-btn vela-btn--filled vela-btn--sm"
                disabled={busy}
                onClick={() => void save()}
              >
                {busy ? "Saving…" : "Save"}
              </button>
              <button
                type="button"
                className="vela-btn vela-btn--text vela-btn--sm"
                onClick={() => {
                  setLabel(endpoint.label);
                  setTag(endpoint.tag);
                  setError(null);
                  setEditing(false);
                }}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="vela-btn vela-btn--text vela-btn--sm"
                onClick={() => setEditing(true)}
              >
                Edit
              </button>
              <ConfirmButton
                className="vela-btn vela-btn--text vela-btn--sm vela-btn--danger"
                message={`Delete "${endpoint.id}" from the registry? Only possible when the config no longer declares it and nothing references it.`}
                onConfirm={() => {
                  void onDelete().then((message) => {
                    if (message) {
                      setError(message);
                    }
                  });
                }}
              >
                Delete
              </ConfirmButton>
            </>
          )}
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
      </td>
    </tr>
  );
}

/** The create/edit form for one link variant; overrides are edited as JSON. */
function VariantForm({
  mode,
  nodeId,
  inbounds,
  initial,
  initialInboundId,
  onSaved,
  onCancel,
}: {
  mode: "create" | "edit";
  nodeId: string;
  inbounds: InboundOut[];
  initial?: InboundLinkOut;
  initialInboundId?: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [id, setId] = useState(initial?.id ?? "");
  const [inboundId, setInboundId] = useState(
    initial?.inbound_id ?? initialInboundId ?? inbounds[0]?.id ?? "",
  );
  const [label, setLabel] = useState(initial?.label ?? "");
  const [overridesText, setOverridesText] = useState(
    JSON.stringify(initial?.overrides ?? {}, null, 2),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attached = inbounds.find((inbound) => inbound.id === inboundId);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    let overrides: unknown;
    try {
      overrides = JSON.parse(overridesText || "{}");
    } catch {
      setError("Overrides must be valid JSON.");
      return;
    }
    if (!overrides || typeof overrides !== "object" || Array.isArray(overrides)) {
      setError("Overrides must be a JSON object.");
      return;
    }
    const body: Omit<InboundLinkIn, "id"> = {
      inbound_id: inboundId,
      label: label.trim(),
      overrides: overrides as Record<string, string | number>,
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
    onSaved();
  };

  return (
    <form onSubmit={submit} className="vela-card vela-card--tonal mt-4">
      <div className="vela-card__head">
        <h3 className="vela-card__title">
          {mode === "create" ? "New variant" : `Edit ${initial?.id}`}
        </h3>
        <span className="vela-card__meta">Attached to {attached?.label ?? "—"}</span>
      </div>
      <div className="vela-card__body">
        {error && (
          <div className="mb-4">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="ID" hint="Lowercase letters, digits, hyphens.">
            <input
              className={inputClass}
              placeholder=" "
              value={id}
              onChange={(event) => setId(event.target.value)}
              disabled={mode === "edit"}
            />
          </Field>
          <Field label="Inbound">
            <select
              className={selectClass}
              value={inboundId}
              onChange={(event) => setInboundId(event.target.value)}
            >
              {inbounds.map((inbound) => (
                <option key={inbound.id} value={inbound.id}>
                  {inbound.label} ({inbound.tag})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Name" hint="Shown in share links for this variant.">
            <input
              className={inputClass}
              placeholder=" "
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <div className="md:col-span-2">
            <Field label="Overrides (JSON object)" hint="address, port, sni, host, path, …">
              <textarea
                className={`${inputClass} vela-field__textarea vela-field__input--mono`}
                placeholder=" "
                style={{ minHeight: 96 }}
                value={overridesText}
                onChange={(event) => setOverridesText(event.target.value)}
                spellCheck={false}
              />
            </Field>
          </div>
        </div>
      </div>
      <div className="vela-card__foot">
        <button
          type="button"
          className="vela-btn vela-btn--text vela-btn--sm"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="vela-btn vela-btn--filled vela-btn--sm"
          disabled={busy}
        >
          {busy ? "Saving…" : mode === "create" ? "Create" : "Save"}
        </button>
      </div>
    </form>
  );
}
