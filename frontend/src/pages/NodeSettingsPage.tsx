/**
 * The node settings tab: identity (label + domain), the certificate
 * environment the node serves, the node token, and the danger zone.
 *
 * WHY the environment applies immediately: it is one flag on the node row
 * (PUT /nodes/:id), the node picks it up on its next pull, and a staged
 * "save" would only add a second state to keep in the admin's head.
 *
 * WHY the danger zone repeats the delete: the header button is the fast
 * path; this card is the one that states the consequence in full.
 */
import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router";

import { deleteNode, mintNodeToken, updateNode } from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import Field from "../components/Field";
import Icon from "../components/icons";
import TokenDialog from "../components/TokenDialog";
import { toast } from "../lib/toast";
import { usePageTitle } from "../lib/usePageTitle";
import { relativeTime } from "../lib/format";
import type { NodeOutletContext } from "./NodeLayout";
import type { NodeTokenOut } from "../types";

export default function NodeSettingsPage() {
  const { node, reload } = useOutletContext<NodeOutletContext>();
  const navigate = useNavigate();
  usePageTitle(`${node.label} · settings`);
  const [label, setLabel] = useState(node.label);
  const [address, setAddress] = useState(node.address);
  const [identityBusy, setIdentityBusy] = useState(false);
  const [minted, setMinted] = useState<NodeTokenOut | null>(null);
  const [minting, setMinting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const saveIdentity = async () => {
    setIdentityBusy(true);
    const result = await updateNode(node.id, { label: label.trim(), address: address.trim() });
    setIdentityBusy(false);
    if (result.error) {
      toast("bad", "Identity not saved", result.error);
      return;
    }
    toast("ok", "Identity saved", address.trim() ? "Used for serverNames and share links" : "Domain cleared");
    void reload();
  };

  const setEnvironment = async (environment: NodeOutletContext["node"]["cert_environment"]) => {
    if (environment === node.cert_environment) return;
    const result = await updateNode(node.id, { cert_environment: environment });
    if (result.error) {
      toast("bad", "Environment not changed", result.error);
      return;
    }
    toast("ok", `Environment set to ${environment}`, "Applied on the node's next pull");
    void reload();
  };

  const mint = async () => {
    setMinting(true);
    const result = await mintNodeToken(node.id);
    setMinting(false);
    if (result.error || !result.data) {
      toast("bad", "Token not generated", result.error ?? undefined);
      return;
    }
    setMinted(result.data);
  };

  const remove = async () => {
    const result = await deleteNode(node.id);
    if (result.error) {
      toast("bad", "Node not deleted", result.error);
      return;
    }
    toast("ok", "Node deleted", `${node.id} keeps running on its host until you destroy it`);
    navigate("/nodes");
  };

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <span className="title">Identity</span>
        </div>
        <div className="card-body form-grid" style={{ paddingTop: 14 }}>
          <div className="form-cols">
            <Field label="Label" htmlFor="ns-label">
              <input id="ns-label" className="input" value={label} onChange={(event) => setLabel(event.target.value)} />
              <span className="help">Shown in lists.</span>
            </Field>
            <Field
              label="Domain"
              htmlFor="ns-address"
              hint={
                <>
                  Used for REALITY <span className="mono">serverNames</span> and share links. Set the DNS record to{" "}
                  <strong>DNS only</strong>; a proxied record breaks the tunnel.
                </>
              }
            >
              <input
                id="ns-address"
                className="input input-mono"
                value={address}
                spellCheck={false}
                onChange={(event) => setAddress(event.target.value)}
              />
            </Field>
          </div>
          <div className="row">
            <span className="spacer" />
            <button
              className="btn btn-primary"
              type="button"
              disabled={identityBusy || (label.trim() === node.label && address.trim() === node.address)}
              onClick={() => void saveIdentity()}
            >
              Save identity
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <span className="title">Certificate environment</span>
        </div>
        <div className="card-body" style={{ paddingTop: 14, gap: 12, display: "grid" }}>
          <div className="seg" role="group" aria-label="Certificate environment">
            <button
              type="button"
              aria-pressed={node.cert_environment === "production"}
              onClick={() => void setEnvironment("production")}
            >
              Production
            </button>
            <button
              type="button"
              aria-pressed={node.cert_environment === "staging"}
              onClick={() => void setEnvironment("staging")}
            >
              Staging
            </button>
          </div>
          <p className="muted" style={{ fontSize: 14, lineHeight: 1.55, maxWidth: "60ch" }}>
            The node serves the selected environment's current certificates. Production renews daily. Staging is for Test
            issue and expires after 7 days.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <span className="title">Node token</span>
        </div>
        <div className="card-body" style={{ paddingTop: 12 }}>
          <p className="muted" style={{ fontSize: 14, lineHeight: 1.55, maxWidth: "62ch" }}>
            Regenerating the token invalidates the current one. A node enrolled with it must enroll again.
          </p>
        </div>
        <div className="card-foot row">
          <span className="spacer" />
          <button className="btn btn-danger" type="button" disabled={minting} onClick={() => void mint()}>
            <Icon name="key" />
            {minting ? "Generating…" : "Regenerate token"}
          </button>
        </div>
      </div>

      <div className="card" style={{ boxShadow: "0 0 0 1px var(--danger-ring-strong), var(--shadow-ambient)" }}>
        <div className="card-head">
          <span className="title" style={{ color: "var(--danger-fg)" }}>
            Danger zone
          </span>
        </div>
        <div className="card-body" style={{ paddingTop: 12 }}>
          <p className="small-2" style={{ color: "var(--fg-2)", lineHeight: 1.55, maxWidth: "62ch" }}>
            Deleting removes the token, config, user access, endpoint registry, REALITY keys and certificate assignment.{" "}
            <strong style={{ color: "var(--danger-fg)" }}>
              The machine keeps running its last applied config; destroy it separately.
            </strong>
          </p>
        </div>
        <div className="card-foot row">
          <span className="mono small-2 dim">{node.id}</span>
          <span className="spacer" />
          <button className="btn btn-danger" type="button" onClick={() => setDeleting(true)}>
            <Icon name="trash" />
            Delete node
          </button>
        </div>
      </div>

      {minted && <TokenDialog nodeId={node.id} minted={minted} onClose={() => setMinted(null)} />}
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
