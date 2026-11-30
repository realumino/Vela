/**
 * Per-node certificate assignment and delivery status.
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
import { useOutletContext } from "react-router";

import {
  getNodeCertDomains,
  getNodeCerts,
  putNodeCertDomains,
  updateNode,
} from "../api";
import Badge from "../components/Badge";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Icon from "../components/icons";
import type { NodeCertDomainOut, NodeOut } from "../types";
import { certTone, daysUntilIso, expiryText } from "../lib/cert";
import { fmtTimestamp, relativeTime } from "../lib/format";
import type { NodeOutletContext } from "./NodeLayout";

type CertEnvironment = NodeOut["cert_environment"];

const ENVIRONMENTS: Array<{ value: CertEnvironment; label: string }> = [
  { value: "production", label: "Production" },
  { value: "staging", label: "Staging" },
];

export default function NodeCertsPage() {
  const { nodeId } = useOutletContext<NodeOutletContext>();
  const [domains, setDomains] = useState<NodeCertDomainOut[] | null>(null);
  const [environment, setEnvironment] = useState<CertEnvironment | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<{
    nginx_ok: number | null;
    nginx_error: string | null;
    cert_synced_at: number | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
    setChecked(
      new Set(list.filter((domain) => domain.assigned).map((domain) => domain.id)),
    );
    if (delivered.data) {
      setStatus({
        nginx_ok: delivered.data.nginx_ok,
        nginx_error: delivered.data.nginx_error,
        cert_synced_at: delivered.data.cert_synced_at,
      });
    } else {
      setStatus({
        nginx_ok: assignment.data?.nginx_ok ?? null,
        nginx_error: assignment.data?.nginx_error ?? null,
        cert_synced_at: assignment.data?.cert_synced_at ?? null,
      });
    }
  }, [nodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (domainId: string) => {
    setNotice(null);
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
    setNotice(null);
    const result = await putNodeCertDomains(nodeId, [...checked]);
    setBusy(false);
    if (result.error) {
      setError(`Save failed: ${result.error}`);
      return;
    }
    setNotice("Saved — the node picks the new set up on its next heartbeat.");
  };

  /**
   * WHAT: switch which environment's current certificates this node gets.
   *
   * WHY the node update endpoint and a reload: the environment is node
   * state, not part of the assignment set, so it is saved per node; the
   * "Current cert" column and the manifest the node will pull both follow
   * from it, so the view must be refetched rather than patched locally.
   */
  const selectEnvironment = async (next: CertEnvironment) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await updateNode(nodeId, { cert_environment: next });
    if (result.error) {
      setBusy(false);
      setError(`Save failed: ${result.error}`);
      return;
    }
    await load();
    setBusy(false);
    setNotice(
      `Now serving ${next} certificates — the node picks the new manifest up on its next heartbeat.`,
    );
  };

  const nginxTone = status?.nginx_ok === 1 ? "ok" : status?.nginx_ok === 0 ? "bad" : "idle";

  return (
    <div className="nodec-grid">
      <div className="nodec-main">
        <div className="vela-toolbar">
          <div className="vela-seg" role="group" aria-label="Certificate environment">
            {ENVIRONMENTS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className="vela-seg__item"
                disabled={busy || environment === null || environment === value}
                aria-pressed={environment === value}
                onClick={() => void selectEnvironment(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="vela-inline justify-end">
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
              disabled={busy || domains === null}
              onClick={() => void save()}
            >
              {busy ? "Saving…" : "Save assignment"}
            </button>
          </div>
        </div>

        {error && <ErrorNote>{error}</ErrorNote>}

        {environment === "staging" && (
          <div className="vela-banner vela-banner--warning" role="note">
            <Icon name="alert-triangle" />
            <span>
              Staging certificates are for testing only and are not trusted by
              clients — test clients must trust the Let&apos;s Encrypt staging root.
              Staging certificates are never renewed and are swept 7 days after
              issuance.
            </span>
          </div>
        )}

        {notice && (
          <div className="vela-banner vela-banner--success" role="status">
            <Icon name="check" />
            <span>{notice}</span>
          </div>
        )}

        {domains === null ? (
          <EmptyState>Loading assignments…</EmptyState>
        ) : domains.length === 0 ? (
          <EmptyState>
            No cert domains exist yet — create one on the Certificates page.
          </EmptyState>
        ) : (
          <section className="vela-card overflow-hidden">
            <div className="vela-card__head">
              <h2 className="vela-card__title">Domain assignment</h2>
              <span className="vela-card__meta">
                {domains.length} domain{domains.length === 1 ? "" : "s"} ·
                serving {environment ?? "—"}
              </span>
            </div>
            <div className="vela-card__body vela-card__body--flush">
              <div className="vela-tablewrap">
                <table
                  className="vela-table min-w-[560px]"
                  aria-label="Domains assigned to this node with their current certificate and status"
                >
                  <thead>
                    <tr>
                      <th scope="col" className="vela-cell--check">
                        <label className="vela-check">
                          <input
                            type="checkbox"
                            checked={
                              domains.length > 0 && checked.size === domains.length
                            }
                            onChange={(event) =>
                              setChecked(
                                event.target.checked
                                  ? new Set(domains.map((domain) => domain.id))
                                  : new Set(),
                              )
                            }
                            aria-label="Select all domains"
                          />
                        </label>
                      </th>
                      <th scope="col" className="vela-table__first">
                        Domain
                      </th>
                      <th scope="col">Current cert</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {domains.map((domain) => {
                      const summary = domain.current_certificate;
                      const days = summary ? daysUntilIso(summary.not_after) : null;
                      return (
                        <tr key={domain.id}>
                          <td className="vela-cell--check">
                            <label className="vela-check">
                              <input
                                type="checkbox"
                                checked={checked.has(domain.id)}
                                onChange={() => toggle(domain.id)}
                                aria-label={`Assign ${domain.name}`}
                              />
                            </label>
                          </td>
                          <td className="vela-table__first">
                            <span
                              className="vela-title-small block max-w-full truncate"
                              title={domain.name}
                            >
                              {domain.name}
                            </span>
                          </td>
                          <td>
                            {summary ? (
                              <span className="flex flex-col items-start gap-0.5">
                                <Badge tone={certTone(days)}>{expiryText(days)}</Badge>
                                <span className="vela-body-small vela-muted">
                                  {summary.environment}
                                </span>
                              </span>
                            ) : (
                              <span className="vela-muted">—</span>
                            )}
                          </td>
                          <td>
                            <Badge tone={domain.status === "active" ? "ok" : "idle"}>
                              {domain.status}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="vela-card__note">
                Unchecking a domain removes it from this node&apos;s manifest on the
                next heartbeat; the certificate itself stays on the plane.
              </p>
            </div>
          </section>
        )}
      </div>

      <aside className="nodec-rail" aria-label="Certificate delivery state">
        <section className="vela-card">
          <div className="vela-card__head">
            <h2 className="vela-card__title">Delivery</h2>
            <span className="vela-card__meta">what the node pulls</span>
          </div>
          <div className="vela-card__body">
            <dl className="vela-kv">
              <div>
                <dt>nginx</dt>
                <dd>
                  {status?.nginx_ok === null || status?.nginx_ok === undefined ? (
                    <span className="vela-muted">—</span>
                  ) : (
                    <Badge tone={nginxTone}>
                      {status.nginx_ok === 1 ? "ok" : "failed"}
                    </Badge>
                  )}
                </dd>
              </div>
              <div>
                <dt>Environment</dt>
                <dd>
                  {environment ? (
                    <Badge tone="idle">{environment}</Badge>
                  ) : (
                    <span className="vela-muted">—</span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Certificate sync</dt>
                <dd
                  className="vela-body-small"
                  title={fmtTimestamp(status?.cert_synced_at ?? null)}
                >
                  {relativeTime(status?.cert_synced_at ?? null)}
                </dd>
              </div>
              <div>
                <dt>Assigned</dt>
                <dd>
                  {domains === null ? (
                    <span className="vela-muted">—</span>
                  ) : (
                    <>
                      <span className="vela-num">{checked.size}</span> of{" "}
                      {domains.length}
                    </>
                  )}
                </dd>
              </div>
            </dl>
          </div>
          {status?.nginx_error && (
            <p className="vela-card__note text-[var(--vela-state-error)]">
              {status.nginx_error}
            </p>
          )}
          <p className="vela-card__note">
            The node pulls its assigned certificates and this environment&apos;s
            manifest on its next heartbeat.
          </p>
        </section>
      </aside>
    </div>
  );
}
