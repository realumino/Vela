/**
 * The node overview tab: convergence (desired vs applied), the last apply
 * failure, the decoy and certificate sync state, warnings, the assigned
 * certificates, and the requested actions.
 *
 * WHY everything reads from the shared sync snapshot: the layout already
 * fetched it, and "at most 30 seconds old" is the heartbeat's job, not
 * this tab's.
 *
 * WHY a pending variant: a node that has never checked in has no sync
 * facts to show; the enroll steps are the only useful content.
 */
import { Link, useOutletContext } from "react-router";

import EmptyState from "../components/EmptyState";
import Icon from "../components/icons";
import { daysUntilIso } from "../lib/cert";
import { relativeTime } from "../lib/format";
import { usePageTitle } from "../lib/usePageTitle";
import type { NodeOutletContext } from "./NodeLayout";
import type { NodeActionOut, NodeSyncOut } from "../types";

export default function NodeOverviewPage() {
  const { nodeId, node, sync } = useOutletContext<NodeOutletContext>();
  usePageTitle(`${node.label} · overview`);

  if (sync?.state === "pending") {
    return <PendingCard nodeId={nodeId} />;
  }

  return (
    <div className="stack">
      <div className="split c-1-1">
        <ConvergenceCard sync={sync} />
        <div className="stack">
          {sync?.last_error && (
            <div className="card">
              <div className="card-head">
                <span className="title">Last apply failed</span>
                <span className="pill pill-danger">
                  <Icon name="alert" className="ic" />
                  health {sync.health ?? "unknown"}
                </span>
              </div>
              <div className="card-body" style={{ paddingTop: 12 }}>
                <div className="codeblock" style={{ maxHeight: 110 }}>
                  <pre>{sync.last_error}</pre>
                </div>
              </div>
              <div className="card-foot">The node keeps running its previous config. Correct the configuration and save.</div>
            </div>
          )}
          <div className="card">
            <div className="card-head">
              <span className="title">Decoy &amp; certificates</span>
            </div>
            <div className="card-body" style={{ display: "grid", gap: 12, paddingTop: 12 }}>
              <div className="row">
                <Icon name="shield" style={{ width: 14, height: 14, color: "var(--fg-3)" }} />
                <span className="small">nginx decoy</span>
                <span className="spacer" />
                {sync?.nginx_ok === 1 && (
                  <span className="pill pill-ok">
                    <span className="dot" />
                    serving
                  </span>
                )}
                {sync?.nginx_ok === 0 && (
                  <span className="pill pill-danger">
                    <span className="dot" />
                    failed
                  </span>
                )}
                {sync && sync.nginx_ok === null && <span className="pill pill-plain">no report</span>}
                {!sync && <span className="pill pill-plain">no report</span>}
              </div>
              {sync?.nginx_ok === 0 && sync.nginx_error && (
                <div className="codeblock" style={{ maxHeight: 80 }}>
                  <pre>{sync.nginx_error}</pre>
                </div>
              )}
              <div className="row">
                <Icon name="cert" style={{ width: 14, height: 14, color: "var(--fg-3)" }} />
                <span className="small">cert sync</span>
                <span className="spacer" />
                <span className="small-2 muted num">{sync?.cert_synced_at ? relativeTime(sync.cert_synced_at) : "never"}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {sync && sync.warnings.length > 0 && (
        <div className="card">
          <div className="card-head">
            <span className="title">Warnings</span>
            <span className="pill pill-warn">{sync.warnings.length}</span>
          </div>
          <div style={{ padding: "0 0 4px" }}>
            {sync.warnings.map((warning) => (
              <div className="att" key={warning}>
                <span className="sev sev-warn">
                  <Icon name="alert" />
                </span>
                <div className="grow small">{warning}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="split c-1-1">
        <div className="card">
          <div className="card-head">
            <span className="title">Assigned certificates</span>
            <div className="end">
              <Link className="link-ink small-2" to={`/nodes/${nodeId}/certs`}>
                Manage
              </Link>
            </div>
          </div>
          {sync && sync.certs.length > 0 ? (
            <div className="scroll-x">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Domain</th>
                    <th>Profile</th>
                    <th className="ta-r">Expires</th>
                  </tr>
                </thead>
                <tbody>
                  {sync.certs.map((cert) => {
                    const days = daysUntilIso(cert.not_after);
                    return (
                      <tr key={`${cert.domain}-${cert.profile}`}>
                        <td className="cell-mono trunc" style={{ maxWidth: 220 }}>
                          {cert.domain}
                        </td>
                        <td>
                          <span className="pill pill-plain">{cert.profile}</span>
                        </td>
                        <td className="ta-r cell-mono">
                          {days === null ? "—" : days <= 0 ? "expired" : `${days}d`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon="cert"
              title="No certificates assigned"
              body="REALITY needs a certificate on the decoy for the node's domain."
              action={
                <Link className="btn btn-secondary" to={`/nodes/${nodeId}/certs`}>
                  Assign certificates
                </Link>
              }
            />
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <span className="title">Requested actions</span>
            <span className="sub">executed by the node</span>
          </div>
          {sync && sync.actions.length > 0 ? (
            <div className="scroll-x">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>State</th>
                    <th className="ta-r">When</th>
                  </tr>
                </thead>
                <tbody>
                  {sync.actions.map((action) => (
                    <ActionRow key={`${action.action}-${action.requested_at}`} action={action} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon="inbox"
              title="No actions requested"
              body="Geodata refreshes automatically every 7 days when the config uses geoip: or geosite: rules."
            />
          )}
          <div className="card-foot">Xray updates arrive with the node image.</div>
        </div>
      </div>
    </div>
  );
}

function ConvergenceCard({ sync }: { sync: NodeSyncOut | null }) {
  const drift = sync !== null && !sync.in_sync && sync.desired_hash !== null;
  return (
    <div className="card">
      <div className="card-head">
        <span className="title">Convergence</span>
        {sync?.in_sync && (
          <span className="pill pill-ok">
            <Icon name="check" className="ic" />
            in sync
          </span>
        )}
        {drift && (
          <span className="pill pill-warn">
            <span className="dot" />
            drifted
          </span>
        )}
        <div className="end">
          <span className="small-2 dim num">seen {sync?.last_seen ? relativeTime(sync.last_seen) : "never"}</span>
        </div>
      </div>
      <div className="card-body" style={{ display: "grid", gap: 14, paddingTop: 14 }}>
        <div className="row wrap" style={{ gap: 8 }}>
          <span className="eyebrow" style={{ marginRight: 2 }}>
            desired
          </span>
          <span className={`hashchip${drift ? " is-drift" : ""}`}>{sync?.desired_hash ?? "—"}</span>
          <Icon name="chev-r" />
          <span className="eyebrow" style={{ margin: "0 2px" }}>
            applied
          </span>
          <span className="hashchip">{sync?.applied_hash ?? "—"}</span>
        </div>
        <div className="kv" style={{ gridTemplateColumns: "auto auto", gap: "6px 22px" }}>
          <div className="row" style={{ gap: 7 }}>
            <span className="eyebrow">agent</span>
            <span className="cell-mono">{sync?.agent_version ?? "—"}</span>
          </div>
          <div className="row" style={{ gap: 7 }}>
            <span className="eyebrow">xray</span>
            <span className="cell-mono">{sync?.xray_version ?? "—"}</span>
          </div>
          <div className="row" style={{ gap: 7 }}>
            <span className="eyebrow">geodata</span>
            <span className="cell-mono">{sync?.geodata_version ?? "—"}</span>
          </div>
          <div className="row" style={{ gap: 7 }}>
            <span className="eyebrow">next pull</span>
            <span className="small-2 dim">within 30 s</span>
          </div>
        </div>
      </div>
      <div className="card-foot">Desired is computed from the saved config. Applied is the config the node last reported.</div>
    </div>
  );
}

function ActionRow({ action }: { action: NodeActionOut }) {
  return (
    <tr>
      <td className="cell-mono">{action.action}</td>
      <td>
        {action.state === "pending" && (
          <span className="pill pill-info">
            <span className="dot" />
            pending
          </span>
        )}
        {action.state === "ok" && (
          <span className="pill pill-ok">
            <Icon name="check" className="ic" />
            ok
          </span>
        )}
        {action.state === "failed" && (
          <span className="pill pill-danger">
            <Icon name="alert" className="ic" />
            failed
          </span>
        )}
      </td>
      <td className="ta-r cell-mono">{relativeTime(action.requested_at)}</td>
    </tr>
  );
}

/** The enroll walkthrough shown until the node's first heartbeat. */
function PendingCard({ nodeId }: { nodeId: string }) {
  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <span className="title">Waiting for first contact</span>
          <span className="pill pill-plain">
            <span className="dot" />
            pending
          </span>
        </div>
        <div className="card-body" style={{ padding: "18px 18px 20px" }}>
          <div className="steps">
            <div className="step-row">
              <span className="n">1</span>
              <div className="t">
                Generate the token and copy the <span className="mono">cloud-init</span> document. The token is shown once.
              </div>
            </div>
            <div className="step-row">
              <span className="n">2</span>
              <div className="t">
                Provide the document as user-data to an Alpine 3.22+ instance, or run the enroll command on any Docker host.
                Open inbound TCP 80 / 443 and UDP 443.
              </div>
            </div>
            <div className="step-row">
              <span className="n">3</span>
              <div className="t">The node checks in every 30 seconds. This page updates when its first heartbeat arrives.</div>
            </div>
          </div>
        </div>
        <div className="card-foot row">
          <span>Allow up to a minute after boot for the first heartbeat.</span>
          <span className="spacer" />
          <Link className="btn btn-secondary" to={`/nodes/${nodeId}/settings`}>
            Generate token
            <Icon name="key" />
          </Link>
        </div>
      </div>
    </div>
  );
}
