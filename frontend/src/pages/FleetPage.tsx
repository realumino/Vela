/**
 * The fleet view: every node with its drift and liveness at a glance.
 *
 * WHY the drift fetch is one sync call per node: the API has no bulk drift
 * endpoint, and the existing node-scoped surface is enough; a failed sync
 * for one node leaves that row "unknown" instead of blanking the table.
 *
 * WHY the page polls every 30 seconds: the design promises heartbeat-age
 * data, and the pull model means nothing here can be pushed to a node.
 *
 * WHY the row menu lives at the top layer: the table scrolls horizontally
 * inside its card, and a menu anchored inside it would be clipped.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { FormEvent } from "react";

import { createNode, deleteNode, getNodeSync, listNodes, mintNodeToken, updateNodeGeodata } from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Menu from "../components/Menu";
import Modal from "../components/Modal";
import TokenDialog from "../components/TokenDialog";
import { toast } from "../lib/toast";
import { fleetRows, type FleetRow } from "../lib/fleet";
import { nearestCert } from "../lib/cert";
import { fmtTimestamp } from "../lib/format";
import { usePageTitle } from "../lib/usePageTitle";
import type { NodeOut, NodeSyncOut, NodeTokenOut } from "../types";

type NodeFilter = "all" | "insync" | "drift" | "unhealthy" | "pending";

function matchesFilter(state: FleetRow["state"], filter: NodeFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "insync":
      return state === "in-sync";
    case "drift":
      return state === "drifted" || state === "error";
    case "unhealthy":
      return state === "error";
    case "pending":
      return state === "pending";
  }
}

export default function FleetPage() {
  usePageTitle("Nodes");
  const [nodes, setNodes] = useState<NodeOut[] | null>(null);
  const [syncs, setSyncs] = useState<Record<string, NodeSyncOut | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<NodeFilter>("all");
  const [adding, setAdding] = useState(false);
  const [tokenFor, setTokenFor] = useState<{ nodeId: string; minted: NodeTokenOut } | null>(null);
  const [deleting, setDeleting] = useState<NodeOut | null>(null);
  const navigate = useNavigate();
  const loading = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    const listing = await listNodes();
    if (listing.error) {
      loading.current = false;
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
    loading.current = false;
    setSyncs(map);
    setError(null);
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const rows = fleetRows(nodes ?? [], syncs);
  const counts: Record<NodeFilter, number> = {
    all: rows.length,
    insync: rows.filter((row) => matchesFilter(row.state, "insync")).length,
    drift: rows.filter((row) => matchesFilter(row.state, "drift")).length,
    unhealthy: rows.filter((row) => matchesFilter(row.state, "unhealthy")).length,
    pending: rows.filter((row) => matchesFilter(row.state, "pending")).length,
  };
  const visible = rows.filter((row) => matchesFilter(row.state, filter));

  const requestToken = async (nodeId: string) => {
    const result = await mintNodeToken(nodeId);
    if (result.error || !result.data) {
      toast("bad", "Token not generated", result.error ?? undefined);
      return;
    }
    setTokenFor({ nodeId, minted: result.data });
  };

  const requestGeodata = async (nodeId: string) => {
    const result = await updateNodeGeodata(nodeId);
    if (result.error) {
      toast("bad", "Geodata refresh not requested", result.error);
      return;
    }
    toast("ok", "Geodata refresh requested", `${nodeId} applies it on its next pull`);
  };

  return (
    <div className="view">
      <div className="page-head">
        <div className="grow">
          <h1 className="page-title">Nodes</h1>
          <p className="page-sub">A node is one row, one token and one container image.</p>
        </div>
        <div className="actions">
          <button className="btn btn-primary" type="button" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            Add node
          </button>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      {nodes !== null && rows.length > 0 && (
        <div className="chips" style={{ marginBottom: 12 }} role="group" aria-label="Filter nodes">
          {(
            [
              ["all", "All"],
              ["insync", "In sync"],
              ["drift", "Drifted"],
              ["unhealthy", "Unhealthy"],
              ["pending", "Pending"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="chip"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label} <span className="n">{counts[value]}</span>
            </button>
          ))}
        </div>
      )}

      <div className="card">
        {nodes === null ? (
          <div style={{ padding: "14px 18px 18px" }}>
            <div className="skel skel-row" />
            <div className="skel skel-row" />
            <div className="skel skel-row" style={{ width: "86%" }} />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon="node"
            title="No nodes yet"
            body="Create a node, then generate its token from the node's Settings page."
            action={
              <button className="btn btn-primary" type="button" onClick={() => setAdding(true)}>
                <Icon name="plus" />
                Add node
              </button>
            }
          />
        ) : (
          <div className="scroll-x">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Node</th>
                  <th>Sync</th>
                  <th>Health</th>
                  <th>Env</th>
                  <th>Versions</th>
                  <th>Cert expiry</th>
                  <th>Created</th>
                  <th className="ta-r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <NodeRow
                    key={row.node.id}
                    row={row}
                    onOpen={() => navigate(`/nodes/${row.node.id}/overview`)}
                    onToken={() => void requestToken(row.node.id)}
                    onGeodata={() => void requestGeodata(row.node.id)}
                    onDelete={() => setDeleting(row.node)}
                  />
                ))}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={8}>
                      <div className="small-2 muted" style={{ padding: "6px 0" }}>
                        No nodes match this filter.
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adding && (
        <CreateNodeDialog
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            setAdding(false);
            toast("ok", "Node created", "Generate its token in Settings");
            navigate(`/nodes/${id}/overview`);
          }}
        />
      )}

      {tokenFor && <TokenDialog nodeId={tokenFor.nodeId} minted={tokenFor.minted} onClose={() => setTokenFor(null)} />}

      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.id}?`}
          body="Removes the token, config, access, registry, REALITY keys and certificate assignment. The machine keeps running its last applied config; destroy it separately."
          typed={deleting.id}
          confirmLabel="Delete node"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            void (async () => {
              const result = await deleteNode(deleting.id);
              if (result.error) {
                toast("bad", "Node not deleted", result.error);
                return;
              }
              toast("ok", "Node deleted", `${deleting.id} keeps running on its host until you destroy it`);
              void load();
            })();
          }}
        />
      )}
    </div>
  );
}

function NodeRow({
  row,
  onOpen,
  onToken,
  onGeodata,
  onDelete,
}: {
  row: FleetRow;
  onOpen: () => void;
  onToken: () => void;
  onGeodata: () => void;
  onDelete: () => void;
}) {
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const { node, sync, state } = row;
  const nearest = sync ? nearestCert(sync.certs) : null;

  return (
    <tr
      className="rowlink"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("button, a, input, select")) return;
        onOpen();
      }}
    >
      <td>
        <div className="cell-main">{node.label}</div>
        <div className="cell-sub">{node.id}</div>
      </td>
      <td>
        {state === "in-sync" && (
          <span className="pill pill-ok">
            <span className="dot" />
            In sync
          </span>
        )}
        {(state === "drifted" || state === "error") && (
          <span className="pill pill-warn">
            <span className="dot" />
            Drifted
          </span>
        )}
        {state === "pending" && (
          <span className="pill pill-plain">
            <span className="dot" />
            Pending
          </span>
        )}
        {state === "no-config" && <span className="pill pill-plain">no config</span>}
        {state === "unknown" && <span className="pill pill-plain">no report yet</span>}
      </td>
      <td>
        {sync?.health?.startsWith("error:") && (
          <span className="pill pill-danger">
            <Icon name="alert" className="ic" />
            {sync.health}
          </span>
        )}
        {sync?.health === "ok" && (
          <span className="pill pill-ok">
            <Icon name="check" className="ic" />
            ok
          </span>
        )}
        {sync && !sync.health && <span className="pill pill-plain">no report yet</span>}
        {!sync && <span className="dim small-2">—</span>}
      </td>
      <td>
        {node.cert_environment === "staging" ? (
          <span className="pill pill-info">staging</span>
        ) : (
          <span className="pill pill-outline">production</span>
        )}
      </td>
      <td>
        <span className="cell-mono" style={{ display: "block" }}>
          agent {sync?.agent_version ?? "—"}
        </span>
        <span className="cell-mono" style={{ display: "block" }}>
          xray {sync?.xray_version ?? "—"}
        </span>
      </td>
      <td>
        {nearest ? (
          <span className="cell-mono" title={nearest.domain}>
            {nearest.days}d
          </span>
        ) : (
          <span className="dim small-2">—</span>
        )}
      </td>
      <td className="cell-mono">{fmtTimestamp(node.created_at)}</td>
      <td className="ta-r">
        <button
          type="button"
          className="btn-icon"
          aria-label={`Actions for ${node.label}`}
          aria-haspopup="true"
          onClick={(event) => setMenuAnchor(event.currentTarget)}
        >
          <Icon name="dots" />
        </button>
        {menuAnchor && (
          <Menu
            anchor={menuAnchor}
            onClose={() => setMenuAnchor(null)}
            items={[
              { icon: "key", label: "Regenerate token…", onSelect: onToken },
              { icon: "refresh", label: "Refresh geodata", onSelect: onGeodata },
              "sep",
              { icon: "trash", label: "Delete node…", danger: true, onSelect: onDelete },
            ]}
          />
        )}
      </td>
    </tr>
  );
}

/**
 * Create a node with the identity the admin must choose. The share-link
 * domain is optional here and can be changed later on the node page.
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
    const trimmedId = id.trim();
    if (!/^[a-z0-9]{1,32}$/.test(trimmedId)) {
      setError("Use 1–32 lowercase letters or digits.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await createNode({
      id: trimmedId,
      label: label.trim(),
      address: address.trim(),
    });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    onCreated(trimmedId);
  };

  return (
    <Modal
      title="Add node"
      width={470}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="add-node-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Creating…" : "Create node"}
          </button>
        </>
      }
    >
      <form id="add-node-form" className="form-grid" onSubmit={submit}>
        <Field label="Node id" htmlFor="an-id" error={error ?? undefined}>
          <input
            id="an-id"
            className={`input input-mono${error ? " is-invalid" : ""}`}
            value={id}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setId(event.target.value)}
          />
          <span className="help">1–32 lowercase letters or digits. Permanent.</span>
        </Field>
        <Field label="Label" htmlFor="an-label">
          <input
            id="an-label"
            className="input"
            value={label}
            autoComplete="off"
            onChange={(event) => setLabel(event.target.value)}
          />
          <span className="help">Shown in lists.</span>
        </Field>
        <Field label={<>Domain <span className="dim" style={{ fontWeight: 400 }}>optional now</span></>} htmlFor="an-address">
          <input
            id="an-address"
            className="input input-mono"
            value={address}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setAddress(event.target.value)}
          />
          <span className="help">
            Used for REALITY <span className="mono">serverNames</span> and share links. Set the DNS record to{" "}
            <strong>DNS only</strong>; a proxied record breaks the tunnel.
          </span>
        </Field>
      </form>
    </Modal>
  );
}
