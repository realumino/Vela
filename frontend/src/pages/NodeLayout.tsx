/**
 * The node detail shell: crumb, header with state pills and the three
 * node-level actions, and one tab per node-scoped view.
 *
 * WHY a layout route: the node and its sync snapshot are fetched once and
 * shared by every tab, so switching tabs never refetches the node, and
 * every tab is a real refreshable child URL (/admin/nodes/tokyo01/config).
 *
 * WHY the child context exposes reload and the sync snapshot: a mutation
 * on any tab (save a config, rotate a key, rename an inbound) changes the
 * header's drift view; the tab asks the shell to refetch instead of
 * duplicating that logic.
 *
 * WHY "Refresh geodata" is conditional: it is the one action a node can
 * be asked to perform, and it only makes sense when the config actually
 * references geoip:/geosite: rules — the authored config is the source.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useNavigate, useParams } from "react-router";
import type { ReactNode } from "react";

import {
  deleteNode,
  getNode,
  getNodeConfig,
  getNodeSync,
  mintNodeToken,
  updateNodeGeodata,
} from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import ErrorNote from "../components/ErrorNote";
import Icon from "../components/icons";
import TokenDialog from "../components/TokenDialog";
import { toast } from "../lib/toast";
import { usePageTitle } from "../lib/usePageTitle";
import type { NodeOut, NodeSyncOut, NodeTokenOut } from "../types";

/** What every node tab gets from the layout: identity, a refetch, and
 * the node plus its last sync snapshot. */
export interface NodeOutletContext {
  nodeId: string;
  reload: () => Promise<void>;
  nodeAddress: string;
  node: NodeOut;
  sync: NodeSyncOut | null;
}

export default function NodeLayout() {
  const { nodeId = "" } = useParams();
  return <NodeDetails key={nodeId} nodeId={nodeId} />;
}

function NodeDetails({ nodeId }: { nodeId: string }) {
  const navigate = useNavigate();
  const [node, setNode] = useState<NodeOut | null>(null);
  const [sync, setSync] = useState<NodeSyncOut | null>(null);
  const [geoUsed, setGeoUsed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [minted, setMinted] = useState<NodeTokenOut | null>(null);
  const [deleting, setDeleting] = useState(false);
  // One mint at a time: a double-fire would rotate twice and the admin
  // would copy a plaintext that is already dead.
  const [minting, setMinting] = useState(false);
  const reloadRequest = useRef(0);

  usePageTitle(node?.label ?? "Node");

  const reload = useCallback(async () => {
    const request = ++reloadRequest.current;
    await Promise.all([
      getNode(nodeId).then((result) => {
        if (request !== reloadRequest.current) return;
        setError(result.error);
        if (result.data) setNode(result.data);
      }),
      getNodeSync(nodeId).then((result) => {
        if (request === reloadRequest.current) setSync(result.data);
      }),
      getNodeConfig(nodeId).then((result) => {
        if (request !== reloadRequest.current) return;
        const text = result.data ? JSON.stringify(result.data) : "";
        setGeoUsed(text.includes("geoip:") || text.includes("geosite:"));
      }),
    ]);
  }, [nodeId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const mint = async () => {
    setMinting(true);
    try {
      const result = await mintNodeToken(nodeId);
      if (result.error) {
        setError(result.error);
        return;
      }
      setMinted(result.data ?? null);
    } finally {
      setMinting(false);
    }
  };

  const refreshGeodata = async () => {
    const result = await updateNodeGeodata(nodeId);
    if (result.error) {
      toast("bad", "Geodata refresh not requested", result.error);
      return;
    }
    toast("ok", "Geodata refresh requested", `${nodeId} applies it on its next pull`);
  };

  const remove = async () => {
    const result = await deleteNode(nodeId);
    if (result.error) {
      setError(result.error);
      return;
    }
    toast("ok", "Node deleted", `${nodeId} keeps running on its host until you destroy it`);
    navigate("/nodes");
  };

  if (error && !node) {
    return (
      <div className="view">
        <ErrorNote>{error}</ErrorNote>
      </div>
    );
  }
  if (!node) {
    return (
      <div className="view">
        <div className="skel skel-line" style={{ width: "30%" }} />
        <div className="skel skel-line mt-12" style={{ width: "50%" }} />
      </div>
    );
  }

  const state = sync && (sync.desired_hash === null ? "no-config" : sync.in_sync ? "in-sync" : sync.last_error ? "error" : sync.applied_hash === null ? "pending" : "drifted");

  return (
    <div className="view">
      <div className="crumb">
        <Link to="/nodes">Nodes</Link>
        <Icon name="chev-r" />
        <span className="here">{node.label}</span>
      </div>
      <div className="page-head">
        <div className="grow">
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <h1 className="page-title">{node.label}</h1>
            {state === "in-sync" && (
              <span className="pill pill-ok">
                <span className="dot" />
                In sync
              </span>
            )}
            {state === "drifted" && (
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
            {node.cert_environment === "staging" && <span className="pill pill-info">staging certs</span>}
          </div>
          <div className="node-idline">
            <span>{node.id}</span>
            <span className="sep">·</span>
            {node.address ? (
              <>
                <span>{node.address}</span>
                <span className="sep">·</span>
              </>
            ) : (
              <>
                <span>domain unset</span>
                <span className="sep">·</span>
              </>
            )}
            <span>created {new Date(node.created_at * 1000).toISOString().slice(0, 10)}</span>
          </div>
        </div>
        <div className="actions">
          {geoUsed && (
            <button className="btn btn-secondary" type="button" onClick={() => void refreshGeodata()}>
              <Icon name="refresh" />
              Refresh geodata
            </button>
          )}
          <button className="btn btn-secondary" type="button" disabled={minting} onClick={() => void mint()}>
            <Icon name="key" />
            {minting ? "Generating…" : "Regenerate token"}
          </button>
          <button className="btn btn-danger" type="button" onClick={() => setDeleting(true)}>
            <Icon name="trash" />
            Delete node
          </button>
        </div>
      </div>
      <div className="tabs" style={{ marginBottom: 22 }} role="tablist" aria-label="Node sections">
        <NavLink to="overview" end>
          Overview
        </NavLink>
        <NavLink to="config">Configuration</NavLink>
        <NavLink to="certs">Certificates</NavLink>
        <TabGate to="links" enabled={node.has_config}>
          Links
        </TabGate>
        <TabGate to="reality" enabled={node.has_config}>
          REALITY
        </TabGate>
        <NavLink to="settings">Settings</NavLink>
      </div>
      <Outlet
        context={{
          nodeId,
          reload,
          nodeAddress: node.address ?? "",
          node,
          sync,
        } satisfies NodeOutletContext}
      />
      {error && <ErrorNote>{error}</ErrorNote>}
      {minted && <TokenDialog nodeId={nodeId} minted={minted} onClose={() => setMinted(null)} />}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${node.id}?`}
          body="Removes the token, config, access, registry, REALITY keys and certificate assignment. The machine keeps running its last applied config; destroy it separately."
          typed={node.id}
          confirmLabel="Delete node"
          danger
          onClose={() => setDeleting(false)}
          onConfirm={() => void remove()}
        />
      )}
    </div>
  );
}

/**
 * Links and REALITY exist only once a config has been applied — without
 * one there is no inbound registry to name or key. The click explains the
 * order instead of pretending the tab is there.
 */
function TabGate({ to, enabled, children }: { to: string; enabled: boolean; children: ReactNode }) {
  if (enabled) {
    return <NavLink to={to}>{children}</NavLink>;
  }
  return (
    <Link
      to={to}
      aria-disabled="true"
      title="Available once this node has a config"
      onClick={(event) => {
        event.preventDefault();
        toast("info", "Not available yet", "Save a config first");
      }}
    >
      {children}
    </Link>
  );
}
