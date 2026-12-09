/**
 * The fleet overview: four stat cards, the fleet table, the attention
 * list, and the plane facts card.
 *
 * WHY one load function and a 30-second interval: the design promises the
 * view is "at most 30 seconds old" (the heartbeat interval), so the page
 * polls quietly instead of waiting for manual refreshes; the Refresh
 * button stays for the moment patience runs out.
 *
 * WHY a failed per-node sync degrades to null: one offline node must
 * blank only its own row, not the page (lib/fleet owns that rule).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";

import {
  getNaming,
  getNodeSync,
  listAdminKeys,
  listCertDomains,
  listDnsCredentials,
  listNodes,
  listUsers,
} from "../api";
import { nearestCert } from "../lib/cert";
import { fleetState } from "../lib/fleet";
import {
  ATTENTION_ICON,
  actionStats,
  attentionItems,
  certStats,
  nodeStats,
  overviewRows,
  planeFacts,
  userStats,
} from "../lib/overview";
import type { AttentionItem, StatCard } from "../lib/overview";
import { relativeTime } from "../lib/format";
import { usePageTitle } from "../lib/usePageTitle";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Icon from "../components/icons";
import type { AdminKeyOut, CertDomainOut, DnsCredentialOut, NamingOut, UserOut } from "../types";

interface OverviewData {
  rows: ReturnType<typeof overviewRows>;
  users: UserOut[];
  domains: CertDomainOut[];
  dns: DnsCredentialOut[];
  keys: AdminKeyOut[];
  naming: NamingOut | null;
}

export default function OverviewPage() {
  usePageTitle("Overview");
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = useRef(false);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    const [nodesR, usersR, domainsR, dnsR, keysR, namingR] = await Promise.all([
      listNodes(),
      listUsers(),
      listCertDomains(),
      listDnsCredentials(),
      listAdminKeys(),
      getNaming(),
    ]);
    const nodes = nodesR.data ?? [];
    const syncPairs = await Promise.all(
      nodes.map(async (node) => [node.id, (await getNodeSync(node.id)).data] as const),
    );
    loading.current = false;
    if (nodesR.error) {
      setError(nodesR.error);
      return;
    }
    setError(null);
    setData({
      rows: overviewRows(nodes, Object.fromEntries(syncPairs)),
      users: usersR.data ?? [],
      domains: domainsR.data ?? [],
      dns: dnsR.data ?? [],
      keys: keysR.data ?? [],
      naming: namingR.data ?? null,
    });
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <div className="view">
      <div className="page-head">
        <div className="grow">
          <h1 className="page-title">Overview</h1>
          <p className="page-sub">Each node's state as of its last heartbeat, at most 30&nbsp;seconds old.</p>
        </div>
        <div className="actions">
          <button className="btn btn-secondary" type="button" onClick={() => void load()}>
            <Icon name="refresh" />
            Refresh
          </button>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      {data === null ? (
        !error && <OverviewSkeleton />
      ) : (
        <>
          <div className="stat-strip" style={{ marginBottom: 16 }}>
            <Stat {...nodeStats(data.rows)} k="Nodes" />
            <Stat {...userStats(data.users)} k="Users" />
            <Stat {...certStats(data.domains)} k="Certificates" />
            <Stat {...actionStats(data.rows.filter((r) => r.sync).map((r) => r.sync!))} k="Node actions" />
          </div>

          <div className="split c-2-1">
            <div className="card">
              <div className="card-head">
                <span className="title">Fleet</span>
                <div className="end">
                  <Link className="link-ink small-2" to="/nodes">
                    All nodes
                  </Link>
                </div>
              </div>
              {data.rows.length === 0 ? (
                <EmptyState icon="node" title="No nodes yet" body="Create a node, then generate its token from the node's Settings page." />
              ) : (
                <>
                  <div className="scroll-x">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Node</th>
                          <th>Sync</th>
                          <th>Health</th>
                          <th>Env</th>
                          <th>Cert expiry</th>
                          <th className="ta-r">Last seen</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.rows.map((row) => (
                          <FleetRow key={row.node.id} row={row} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="card-foot">A heartbeat older than ~30&nbsp;s means the node lost network egress.</div>
                </>
              )}
            </div>

            <div className="stack">
              <div className="card">
                <div className="card-head">
                  <span className="title">Needs attention</span>
                </div>
                {attentionItems(data.rows, data.domains, data.dns).length === 0 ? (
                  <div className="card-body" style={{ padding: "26px 18px 28px", textAlign: "center" }}>
                    <Icon name="check" style={{ width: 20, height: 20, margin: "0 auto 10px", color: "var(--ok-fg)" }} />
                    <p style={{ fontSize: 13, fontWeight: 600 }}>Nothing needs attention</p>
                    <p style={{ fontSize: 12.5, color: "var(--fg-3)", marginTop: 3 }}>
                      Warnings, failed applies and expiring certificates appear here.
                    </p>
                  </div>
                ) : (
                  <div style={{ padding: "6px 0 8px" }}>
                    {attentionItems(data.rows, data.domains, data.dns).map((item, index) => (
                      <AttentionRow key={index} item={item} />
                    ))}
                  </div>
                )}
              </div>

              <PlaneCard facts={planeFacts(data.keys, data.dns, data.naming)} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ k, value, detail, dot }: { k: string } & StatCard) {
  return (
    <div className="stat">
      <div className="k">{k}</div>
      <div className="v">{value}</div>
      <div className="d">
        <span className={`dot dot-${dot}`} />
        {detail}
      </div>
    </div>
  );
}

function FleetRow({ row }: { row: ReturnType<typeof overviewRows>[number] }) {
  const navigate = useNavigate();
  const state = fleetState(row.sync);
  const nearest = row.sync ? nearestCert(row.sync.certs) : null;
  return (
    <tr
      className="rowlink"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("button, a, input, select")) return;
        navigate(`/nodes/${row.node.id}/overview`);
      }}
    >
      <td>
        <div className="cell-main">{row.node.label}</div>
        <div className="cell-sub">{row.node.id}</div>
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
        {row.sync?.health?.startsWith("error:") && (
          <span className="pill pill-danger">
            <Icon name="alert" className="ic" />
            {row.sync.health}
          </span>
        )}
        {row.sync?.health === "ok" && (
          <span className="pill pill-ok">
            <Icon name="check" className="ic" />
            ok
          </span>
        )}
        {row.sync && !row.sync.health && <span className="pill pill-plain">no report yet</span>}
        {!row.sync && <span className="dim small-2">—</span>}
      </td>
      <td>
        {row.node.cert_environment === "staging" ? (
          <span className="pill pill-info">staging</span>
        ) : (
          <span className="pill pill-outline">production</span>
        )}
      </td>
      <td>
        {nearest ? (
          <span className="cell-mono">{nearest.days}d</span>
        ) : (
          <span className="dim small-2">—</span>
        )}
      </td>
      <td className="ta-r cell-mono">{row.sync?.last_seen ? relativeTime(row.sync.last_seen) : "never"}</td>
    </tr>
  );
}

const SEV_CLASS = { bad: "sev-bad", warn: "sev-warn", info: "sev-info" } as const;

function AttentionRow({ item }: { item: AttentionItem }) {
  return (
    <div className="att">
      <span className={`sev ${SEV_CLASS[item.severity]}`}>
        <Icon name={ATTENTION_ICON[item.severity]} />
      </span>
      <div className="grow">
        <div className="t">{item.title}</div>
        <div className="s">{item.sub}</div>
      </div>
      <Link className="go" to={item.href}>
        {item.goLabel}
        <Icon name="chev-r" />
      </Link>
    </div>
  );
}

function PlaneCard({ facts }: { facts: ReturnType<typeof planeFacts> }) {
  return (
    <div className="card">
      <div className="card-head">
        <span className="title">Plane</span>
      </div>
      <div className="card-body" style={{ display: "grid", gap: 12, paddingTop: 12 }}>
        <div className="row wrap">
          <Icon name="lock" style={{ width: 14, height: 14, color: "var(--fg-3)" }} />
          <span className="small">Admin keys</span>
          <span className="spacer" />
          <span className="small-2 muted">{facts.keysDetail}</span>
        </div>
        <div className="row wrap">
          <Icon name="globe" style={{ width: 14, height: 14, color: "var(--fg-3)" }} />
          <span className="small">DNS credentials</span>
          <span className="spacer" />
          {facts.dnsActive ? (
            <span className="pill pill-ok">
              <span className="dot" />
              enabled
            </span>
          ) : (
            <Link className="pill pill-warn" style={{ textDecoration: "none" }} to="/certificates/dns">
              <Icon name="alert" className="ic" />
              none enabled
            </Link>
          )}
        </div>
        <div className="row wrap">
          <Icon name="name" style={{ width: 14, height: 14, color: "var(--fg-3)" }} />
          <span className="small">Link naming</span>
          <span className="spacer" />
          <span className="small-2 muted mono">{facts.linkTemplate}</span>
        </div>
      </div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <>
      <div className="stat-strip" style={{ marginBottom: 16 }}>
        {["40%", "34%", "52%", "44%"].map((w) => (
          <div className="stat" key={w}>
            <div className="skel skel-line" style={{ width: w }} />
            <div className="skel skel-line" style={{ width: "26%", height: 26, marginTop: 10 }} />
            <div className="skel skel-line" style={{ width: "50%", marginTop: 12 }} />
          </div>
        ))}
      </div>
      <div className="split c-2-1">
        <div className="card">
          <div className="card-body" style={{ padding: "14px 18px 18px" }}>
            <div className="skel skel-row" />
            <div className="skel skel-row" />
            <div className="skel skel-row" style={{ width: "86%" }} />
          </div>
        </div>
        <div className="card">
          <div className="card-body" style={{ padding: "14px 18px 18px" }}>
            <div className="skel skel-row" />
            <div className="skel skel-row" style={{ width: "78%" }} />
          </div>
        </div>
      </div>
    </>
  );
}
