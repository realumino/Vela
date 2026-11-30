/**
 * The fleet view: every node with its drift and liveness at a glance.
 *
 * WHY the drift fetch is one sync call per node: the API has no bulk drift
 * endpoint, and the milestone's claim is that the existing node-scoped
 * surface is enough. The fan-out is deliberate and bounded by the fleet
 * size; a bulk endpoint can be added later without changing this page's
 * shape. A failed sync for one node leaves that row "unknown" instead of
 * blanking the table.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { FormEvent } from "react";

import { createNode, getNodeSync, listNodes } from "../api";
import Badge from "../components/Badge";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import HashChip from "../components/HashChip";
import Icon from "../components/icons";
import Modal from "../components/Modal";
import { inputClass } from "../components/styles";
import type { FleetRow } from "../lib/fleet";
import { STATE_LABEL, STATE_TONE, fleetRows } from "../lib/fleet";
import { daysUntilIso, nearestCert } from "../lib/cert";
import { relativeTime } from "../lib/format";
import type { NodeOut, NodeSyncOut } from "../types";

export default function FleetPage() {
  const [nodes, setNodes] = useState<NodeOut[] | null>(null);
  const [syncs, setSyncs] = useState<Record<string, NodeSyncOut | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    const listing = await listNodes();
    if (listing.error) {
      setError(listing.error);
      setNodes([]);
      return;
    }
    const list = listing.data ?? [];
    setNodes(list);
    const results = await Promise.all(list.map((node) => getNodeSync(node.id)));
    const map: Record<string, NodeSyncOut | null> = {};
    list.forEach((node, index) => {
      map[node.id] = results[index].data;
    });
    setSyncs(map);
    setError(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = fleetRows(nodes ?? [], syncs);
  const inSync = rows.filter((row) => row.state === "in-sync").length;
  const drifted = rows.filter((row) => row.state === "drifted").length;
  const errored = rows.filter((row) => row.state === "error").length;
  const attention = drifted + errored;
  const firstError =
    rows.find((row) => row.sync?.last_error)?.sync?.last_error ?? null;

  let nextExpiry: { domain: string; days: number } | null = null;
  for (const row of rows) {
    for (const cert of row.sync?.certs ?? []) {
      const days = daysUntilIso(cert.not_after);
      if (days !== null && (!nextExpiry || days < nextExpiry.days)) {
        nextExpiry = { domain: cert.domain, days };
      }
    }
  }

  return (
    <>
      <div className="vela-pagehead">
        <div className="vela-pagehead__text">
          <h1 className="vela-pagehead__title">Nodes</h1>
        </div>
        <div className="vela-pagehead__actions">
          <button
            type="button"
            className="vela-btn vela-btn--outlined"
            onClick={() => void load()}
          >
            <Icon name="refresh-cw" />
            Refresh
          </button>
          <button
            type="button"
            className="vela-btn vela-btn--filled"
            onClick={() => setAdding(true)}
          >
            <Icon name="plus" />
            Add node
          </button>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="page-body">
        <div className="vela-card vela-card--filled nodes-summary-card">
          <div className="vela-card__body vela-card__body--flush">
            <div className="nodes-summary">
              <div className="nodes-summary__cell">
                <span className="vela-headline-medium nodes-summary__value">
                  {rows.length}
                </span>
                <span className="vela-label-medium nodes-summary__label">
                  Nodes
                </span>
                <span className="vela-body-small nodes-summary__hint">
                  {drifted} drifted · {errored} error
                </span>
              </div>
              <div className="nodes-summary__cell">
                <span className="vela-headline-medium nodes-summary__value">
                  {inSync}
                </span>
                <span className="vela-label-medium nodes-summary__label">
                  In sync
                </span>
                <span className="vela-body-small nodes-summary__hint">
                  configuration matches desired
                </span>
              </div>
              <div className="nodes-summary__cell">
                <span className="vela-headline-medium nodes-summary__value">
                  {attention}
                </span>
                <span className="vela-label-medium nodes-summary__label">
                  Needs attention
                </span>
                <span className="vela-body-small nodes-summary__hint">
                  {firstError ?? "no reported errors"}
                </span>
              </div>
              <div className="nodes-summary__cell">
                <span className="vela-headline-medium nodes-summary__value">
                  {nextExpiry
                    ? `${nextExpiry.days} day${nextExpiry.days === 1 ? "" : "s"}`
                    : "—"}
                </span>
                <span className="vela-label-medium nodes-summary__label">
                  Earliest expiry
                </span>
                <span className="vela-body-small nodes-summary__hint">
                  {nextExpiry?.domain ?? "no certificate reported"}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="vela-toolbar">
          <span className="vela-toolbar__meta">
            <span className="vela-num">{rows.length}</span> node
            {rows.length === 1 ? "" : "s"}
            {drifted > 0 ? ` · ${drifted} drifted` : ""}
          </span>
        </div>

        {nodes === null ? (
          <EmptyState>Loading nodes…</EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState>No nodes yet — add the first one.</EmptyState>
        ) : (
          <div className="vela-card nodes-tablecard">
            <div className="vela-card__body vela-card__body--flush">
              <div className="vela-tablewrap">
                <FleetTable rows={rows} />
              </div>
              <p className="vela-card__note">
                Drift is computed from the applied and desired config hashes
                reported at each heartbeat.
              </p>
            </div>
          </div>
        )}
      </div>

      {adding && (
        <CreateNodeDialog
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            setAdding(false);
            navigate(`/nodes/${id}`);
          }}
        />
      )}
    </>
  );
}

/** The one table of nodes; a row links to that node's detail page. */
function FleetTable({ rows }: { rows: FleetRow[] }) {
  return (
    <table className="vela-table vela-table--fixed nodes-table">
      <caption className="nodes-caption">
        Enrolled nodes with configuration drift, liveness and certificate state
      </caption>
      <thead>
        <tr>
          <th scope="col" className="vela-table__first nodes-col--node">
            Node
          </th>
          <th scope="col" className="nodes-col--domain">
            Domain
          </th>
          <th scope="col" className="nodes-col--state">
            State
          </th>
          <th scope="col" className="nodes-col--health">
            Health
          </th>
          <th scope="col" className="nodes-col--tls">
            TLS certificate
          </th>
          <th scope="col" className="nodes-col--seen">
            Last seen
          </th>
          <th scope="col" className="nodes-col--config">
            Configuration
          </th>
          <th scope="col" className="nodes-col--error">
            Last error
          </th>
          <th scope="col" className="nodes-col--chev" aria-label="Row actions" />
        </tr>
      </thead>
      <tbody>
        {rows.map(({ node, sync, state }) => (
          <tr key={node.id}>
            <td className="vela-table__first">
              <div className="vela-stack">
                <Link className="vela-rowlink nodes-namelink" to={`/nodes/${node.id}`}>
                  <strong>{node.label}</strong>
                </Link>
                <span className="vela-mono vela-muted nodes-truncate">
                  {node.id}
                </span>
              </div>
            </td>
            <td className="vela-cell--mono">
              <span className="nodes-truncate" title={node.address || undefined}>
                {node.address || "—"}
              </span>
            </td>
            <td>
              <div className="vela-inline">
                <Badge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</Badge>
                {sync && sync.warnings.length > 0 && (
                  <span className="vela-body-small vela-muted" title={sync.warnings.join("\n")}>
                    {sync.warnings.length} warning
                    {sync.warnings.length === 1 ? "" : "s"}
                  </span>
                )}
              </div>
            </td>
            <td>
              <HealthCell health={sync?.health ?? null} />
            </td>
            <td>
              <TlsCertCell certs={sync?.certs ?? []} />
            </td>
            <td>
              <span className="vela-num vela-muted">
                {relativeTime(sync?.last_seen ?? null)}
              </span>
            </td>
            <td>
              <div className="vela-stack nodes-hashes">
                <HashChip hash={sync?.applied_hash ?? null} label="applied" />
                <HashChip hash={sync?.desired_hash ?? null} label="desired" />
              </div>
            </td>
            <td>
              {sync?.last_error ? (
                <span className="vela-body-small nodes-err">
                  {sync.last_error}
                </span>
              ) : (
                <span className="nodes-dash">—</span>
              )}
            </td>
            <td className="vela-cell--actions">
              <Link
                to={`/nodes/${node.id}`}
                className="vela-iconbtn vela-iconbtn--sm"
                aria-label={`Open ${node.label}`}
              >
                <Icon name="chevron-right" />
              </Link>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The fleet health column: a coloured marker plus the reported state, so a
 * healthy row and an unreported one never read alike at a glance. The
 * server stores "ok" on a succeeded stage and "error:<stage>" otherwise
 * (node_state_service.ts) — never "healthy".
 */
function HealthCell({ health }: { health: string | null }) {
  if (!health) {
    return (
      <span className="nodes-health" data-tone="neutral">
        <span className="vela-dot" aria-hidden="true" />
        unknown
      </span>
    );
  }
  return (
    <span
      className="nodes-health"
      data-tone={health === "ok" ? "success" : "warning"}
    >
      <span className="vela-dot" aria-hidden="true" />
      {health}
    </span>
  );
}

/**
 * The fleet TLS column: the nearest expiry across the node's assigned
 * certificates. WHY the nearest: the admin's renewal attention goes to
 * the soonest deadline, and the cron renews per-domain anyway.
 */
function TlsCertCell({
  certs,
}: {
  certs: Array<{ domain: string; not_after: string; profile: string }>;
}) {
  const nearest = nearestCert(certs);
  if (!nearest) {
    return <span className="nodes-dash">—</span>;
  }
  return (
    <div
      className="vela-stack"
      title={certs.map((cert) => `${cert.domain} · ${cert.profile}`).join("\n")}
    >
      <span className="vela-num nodes-truncate">
        {nearest.days} days left
      </span>
      <span className="vela-mono vela-muted nodes-truncate">
        {nearest.domain}
      </span>
    </div>
  );
}

/**
 * Create a node with the identity the admin must choose. The share-link
 * domain is optional here and can be changed later on the node page; the
 * node's reported IP shows up on its own after the node enrolls.
 */
function CreateNodeDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [id, setId] = useState("");
  const [label, setLabel] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await createNode({
      id: id.trim(),
      label: label.trim(),
      address: address.trim(),
    });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    onCreated(id.trim());
  };

  return (
    <Modal
      title="Add node"
      description="The id is permanent and keys every config tag; the label is what the fleet shows."
      icon="server"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="vela-btn vela-btn--text"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="add-node-form"
            className="vela-btn vela-btn--filled"
            disabled={busy || !id.trim() || !label.trim()}
          >
            {busy ? "Creating…" : "Create node"}
          </button>
        </>
      }
    >
      <form id="add-node-form" className="vela-stack" onSubmit={submit}>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field label="Node ID" hint="Lowercase letters and digits, max 32.">
          <input
            className={inputClass}
            placeholder=" "
            value={id}
            autoComplete="off"
            spellCheck="false"
            onChange={(event) => setId(event.target.value)}
            aria-label="Node ID"
          />
        </Field>
        <Field
          label="Node label"
          hint="Shown in the fleet, in share links, and in per-node access sections."
        >
          <input
            className={inputClass}
            placeholder=" "
            value={label}
            autoComplete="off"
            onChange={(event) => setLabel(event.target.value)}
            aria-label="Node label"
          />
        </Field>
        <Field
          label="Address"
          hint="Optional share-link domain; it can be set or changed later on the node page."
        >
          <input
            className={inputClass}
            placeholder=" "
            value={address}
            autoComplete="off"
            spellCheck="false"
            onChange={(event) => setAddress(event.target.value)}
            aria-label="Node address"
          />
        </Field>
      </form>
    </Modal>
  );
}
