/**
 * The node's certificate assignment: which cert domains the decoy serves
 * and which environment's current certificates it pulls.
 *
 * WHY assignment lives here and not on the domain page: assignment is
 * per-node by definition (the node pulls by node id), and the domain
 * page is already dense; this page answers one question — "what does
 * this node have, and is nginx happy about it".
 *
 * WHY the environment selector is here too: which ACME environment's
 * current certificates reach this node is a per-node delivery decision,
 * exactly like the assignment beside it, and both are read back from the
 * same cert-domains view.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router";

import { getNodeCertDomains, getNodeCerts, putNodeCertDomains, updateNode } from "../api";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Icon from "../components/icons";
import { certTone, daysUntilIso } from "../lib/cert";
import { toast } from "../lib/toast";
import { usePageTitle } from "../lib/usePageTitle";
import type { NodeCertDomainOut, NodeOut } from "../types";
import type { NodeOutletContext } from "./NodeLayout";

type CertEnvironment = NodeOut["cert_environment"];

export default function NodeCertsPage() {
  const { nodeId, node, reload } = useOutletContext<NodeOutletContext>();
  usePageTitle(`${node.label} · certificates`);
  const [domains, setDomains] = useState<NodeCertDomainOut[] | null>(null);
  const [environment, setEnvironment] = useState<CertEnvironment | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<{
    nginx_ok: number | null;
    cert_synced_at: number | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [assignment, delivered] = await Promise.all([
      getNodeCertDomains(nodeId),
      getNodeCerts(nodeId).catch(() => ({ data: null, error: null, status: 0 })),
    ]);
    if (assignment.error) {
      setError(assignment.error);
      setDomains([]);
      return;
    }
    setError(null);
    const list = assignment.data?.domains ?? [];
    setDomains(list);
    setEnvironment(assignment.data?.cert_environment ?? null);
    setChecked(new Set(list.filter((domain) => domain.assigned).map((domain) => domain.id)));
    setStatus({
      nginx_ok: delivered.data?.nginx_ok ?? assignment.data?.nginx_ok ?? null,
      cert_synced_at: delivered.data?.cert_synced_at ?? assignment.data?.cert_synced_at ?? null,
    });
  }, [nodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (domainId: string) => {
    setChecked((previous) => {
      const next = new Set(previous);
      if (next.has(domainId)) {
        next.delete(domainId);
      } else {
        next.add(domainId);
      }
      return next;
    });
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    const result = await putNodeCertDomains(nodeId, [...checked]);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      toast("bad", "Assignment not saved", result.error);
      return;
    }
    toast("ok", "Assignment saved", "Applied on the node's next pull");
  };

  const selectEnvironment = async (next: CertEnvironment) => {
    if (environment === null || next === environment) return;
    setBusy(true);
    setError(null);
    const result = await updateNode(nodeId, { cert_environment: next });
    if (result.error) {
      setBusy(false);
      setError(result.error);
      return;
    }
    await load();
    setBusy(false);
    void reload();
    toast("ok", `Environment set to ${next}`, "Applied on the node's next pull");
  };

  return (
    <div className="stack">
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="row" style={{ gap: 14, flexWrap: "wrap" }}>
        <div className="seg" role="group" aria-label="Certificate environment">
          <button type="button" aria-pressed={environment === "production"} disabled={busy} onClick={() => void selectEnvironment("production")}>
            Production
          </button>
          <button type="button" aria-pressed={environment === "staging"} disabled={busy} onClick={() => void selectEnvironment("staging")}>
            Staging
          </button>
        </div>
        <div className="row" style={{ gap: 6 }}>
          {status?.nginx_ok === 1 && (
            <span className="pill pill-ok">
              <span className="dot" />
              decoy serving
            </span>
          )}
          {status && status.nginx_ok !== 1 && (
            <span className="pill pill-plain">{status.nginx_ok === null ? "decoy: no report" : "decoy failed"}</span>
          )}
          <span className="pill pill-plain">
            cert synced <span className="num" style={{ marginLeft: 3 }}>{status?.cert_synced_at ? "yes" : "never"}</span>
          </span>
        </div>
        <span className="spacer" />
        <span className="small-2 dim">The node serves the selected environment.</span>
      </div>

      <div className="card">
        <div className="card-head">
          <span className="title">Assignment</span>
          <span className="sub">domains served by the decoy</span>
        </div>
        {domains === null ? (
          <div className="card-body" style={{ padding: "14px 18px 18px" }}>
            <div className="skel skel-row" />
            <div className="skel skel-row" />
          </div>
        ) : domains.length === 0 ? (
          <EmptyState
            icon="cert"
            title="No cert domains exist yet"
            body="Create one on the Certificates page, then assign it here."
            action={
              <Link className="btn btn-secondary" to="/certificates">
                Open certificates
              </Link>
            }
          />
        ) : (
          <>
            <div className="scroll-x">
              <table className="tbl" aria-label="Domains assigned to this node with their current certificate and status">
                <thead>
                  <tr>
                    <th style={{ width: 34 }}>
                      <input
                        type="checkbox"
                        checked={domains.length > 0 && checked.size === domains.length}
                        onChange={(event) =>
                          setChecked(event.target.checked ? new Set(domains.map((domain) => domain.id)) : new Set())
                        }
                        aria-label="Select all domains"
                        style={{ accentColor: "var(--fg)", width: 14, height: 14 }}
                      />
                    </th>
                    <th>Domain</th>
                    <th>Current ({environment === "staging" ? "staging" : "production"})</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {domains.map((domain) => {
                    const summary = domain.current_certificate;
                    const days = summary ? daysUntilIso(summary.not_after) : null;
                    return (
                      <tr key={domain.id}>
                        <td>
                          <input
                            type="checkbox"
                            checked={checked.has(domain.id)}
                            onChange={() => toggle(domain.id)}
                            aria-label={`Assign ${domain.name}`}
                            style={{ accentColor: "var(--fg)", width: 14, height: 14 }}
                          />
                        </td>
                        <td>
                          <div className="cell-main mono" style={{ fontSize: 12.5 }}>
                            {domain.name}
                          </div>
                        </td>
                        <td>
                          {summary ? (
                            <>
                              <div className="cell-mono" style={{ fontSize: 12 }}>
                                {certTone(days) === "bad" ? "expired" : `${days}d`}
                              </div>
                              <div className="cell-sub num">{summary.serial.slice(0, 12)}…</div>
                            </>
                          ) : environment === "staging" ? (
                            <span className="dim small-2">issued by Test issue</span>
                          ) : (
                            <span className="dim small-2">no certificate issued</span>
                          )}
                        </td>
                        <td>
                          {domain.status === "active" ? (
                            <span className="pill pill-ok">active</span>
                          ) : (
                            <span className="pill pill-warn">{domain.status}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="card-foot row">
              <span>Production certificates renew daily at 03:17&nbsp;UTC. Staging certificates expire after 7&nbsp;days.</span>
              <span className="spacer" />
              <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void save()}>
                {busy ? "Saving…" : "Save assignment"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
