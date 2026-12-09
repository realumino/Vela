/**
 * The certificate subsystem: the Domains tab (table + one drawer per
 * domain) and the DNS credentials tab.
 *
 * WHY one page for both tabs: the operator's flow is linear — create a
 * domain, verify with a test issuance, then issue for real — and every
 * step reads the same resources (domains, runs, zones, DNS credentials).
 *
 * WHY the drawer is a URL query (?d=): the overview attention list and
 * table rows deep-link into an open drawer, so a refresh keeps it open.
 *
 * WHY verify and save are separate DNS actions: verification talks to
 * Cloudflare with the pasted token and stores nothing; saving verifies
 * and seals. The plaintext exists only while the operator is typing it.
 */
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router";

import {
  activateDnsCredential,
  createCertDomain,
  deactivateDnsCredential,
  deleteCertDomain,
  deleteDnsCredential,
  downloadCertificateArtifact,
  issueCertDomain,
  listCertDomainRuns,
  listCertDomains,
  listDnsCredentials,
  listZones,
  saveDnsCredential,
  testIssueCertDomain,
  updateCertDomain,
  verifyDnsToken,
} from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import Drawer from "../components/Drawer";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Menu from "../components/Menu";
import Modal from "../components/Modal";
import { toast } from "../lib/toast";
import { usePageTitle } from "../lib/usePageTitle";
import { fmtTimestamp } from "../lib/format";
import type { CertDomainOut, CertRunOut, DnsCredentialOut, ZoneOut } from "../types";

export default function CertificatesPage() {
  const location = useLocation();
  const tab = location.pathname.endsWith("/dns") ? "dns" : "domains";
  usePageTitle(tab === "dns" ? "DNS credentials" : "Certificates");

  const [domains, setDomains] = useState<CertDomainOut[] | null>(null);
  const [zones, setZones] = useState<ZoneOut[]>([]);
  const [creds, setCreds] = useState<DnsCredentialOut[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const drawerId = searchParams.get("d");
  const [adding, setAdding] = useState(false);
  const [runs, setRuns] = useState<CertRunOut[] | null>(null);
  const [deleteDomain, setDeleteDomain] = useState<CertDomainOut | null>(null);
  const [deleteCred, setDeleteCred] = useState<DnsCredentialOut | null>(null);
  const [pendingIssue, setPendingIssue] = useState<CertDomainOut | null>(null);

  const load = useCallback(async () => {
    const [domainResult, zoneResult, credResult] = await Promise.all([
      listCertDomains(),
      listZones().catch(() => ({ data: null, error: null, status: 0 })),
      listDnsCredentials().catch(() => ({ data: null, error: null, status: 0 })),
    ]);
    if (domainResult.error) {
      setError(domainResult.error);
      setDomains([]);
      return;
    }
    setError(null);
    setDomains(domainResult.data ?? []);
    if (zoneResult.data) setZones(zoneResult.data);
    if (credResult.data) setCreds(credResult.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openRuns = useCallback(async (domainId: string) => {
    const result = await listCertDomainRuns(domainId);
    setRuns(result.data ?? []);
  }, []);

  useEffect(() => {
    if (drawerId) {
      setRuns(null);
      void openRuns(drawerId);
    }
  }, [drawerId, openRuns]);

  const drawerDomain = domains?.find((domain) => domain.id === drawerId) ?? null;

  const openDrawer = (id: string) => setSearchParams((params) => {
    params.set("d", id);
    return params;
  });
  const closeDrawer = () => setSearchParams((params) => {
    params.delete("d");
    return params;
  });

  const issue = async (domain: CertDomainOut, confirm: string) => {
    const result = await issueCertDomain(domain.id, confirm);
    if (result.error) {
      toast("bad", "Production run not started", result.error);
      return;
    }
    toast("info", "Production run started", domain.name);
    await openRuns(domain.id);
    await load();
  };

  const testIssue = async (domain: CertDomainOut) => {
    const result = await testIssueCertDomain(domain.id);
    if (result.error) {
      toast("bad", "Staging run not started", result.error);
      return;
    }
    toast("info", "Staging run started", domain.name);
    await openRuns(domain.id);
    await load();
  };

  return (
    <div className="view">
      <div className="page-head">
        <div className="grow">
          <h1 className="page-title">{tab === "dns" ? "DNS credentials" : "Certificates"}</h1>
          <p className="page-sub">
            {tab === "dns" ? (
              <>
                The Cloudflare API tokens that create <span className="mono">_acme-challenge</span> TXT records.
                Issuance uses an enabled credential that can read the domain's zone.
              </>
            ) : (
              "Let's Encrypt certificates issued by DNS-01. Each domain has a production and a staging certificate."
            )}
          </p>
        </div>
        <div className="actions">
          <button className="btn btn-primary" type="button" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            {tab === "dns" ? "Add credential" : "Add domain"}
          </button>
        </div>
      </div>

      <div className="tabs" style={{ marginBottom: 20 }}>
        <Link to="/certificates" aria-current={tab === "domains" ? "page" : undefined}>
          Domains
        </Link>
        <Link to="/certificates/dns" aria-current={tab === "dns" ? "page" : undefined}>
          DNS credentials
        </Link>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      {tab === "domains" ? (
        <div className="card">
          {domains === null ? (
            <div style={{ padding: "14px 18px 18px" }}>
              <div className="skel skel-row" />
              <div className="skel skel-row" />
            </div>
          ) : domains.length === 0 ? (
            <EmptyState
              icon="cert"
              title="No cert domains yet"
              body="Add a domain, then start with Test issue to verify DNS and CAA."
              action={
                <button className="btn btn-primary" type="button" onClick={() => setAdding(true)}>
                  <Icon name="plus" />
                  Add domain
                </button>
              }
            />
          ) : (
            <>
              <div className="scroll-x">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Domain</th>
                      <th>Zone</th>
                      <th>Status</th>
                      <th>Production current</th>
                      <th>Staging current</th>
                      <th>Renewal</th>
                      <th className="ta-r">History</th>
                    </tr>
                  </thead>
                  <tbody>
                    {domains.map((domain) => (
                      <tr
                        key={domain.id}
                        className="rowlink"
                        onClick={(event) => {
                          if ((event.target as HTMLElement).closest("button, a, input, select")) return;
                          openDrawer(domain.id);
                        }}
                      >
                        <td>
                          <div className="cell-main mono" style={{ fontSize: 12.5 }}>
                            {domain.name}
                          </div>
                          <div className="row mt-4" style={{ gap: 5 }}>
                            {domain.include_wildcard && (
                              <span className="pill pill-plain" style={{ fontSize: 12 }}>
                                wildcard
                              </span>
                            )}
                            {domain.last_error && (
                              <span className="pill pill-danger" style={{ fontSize: 12 }}>
                                <Icon name="alert" className="ic" />
                                last run failed
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="cell-mono">{zoneName(zones, domain.zone_id)}</td>
                        <td>
                          {domain.status === "active" ? (
                            <span className="pill pill-ok">active</span>
                          ) : (
                            <span className="pill pill-warn">{domain.status}</span>
                          )}
                        </td>
                        <td>
                          {domain.production_certificate ? (
                            <>
                              <div className="cell-mono">{domain.production_certificate.serial.slice(0, 16)}…</div>
                              <div className="cell-sub num">{domain.production_certificate.not_after.slice(0, 10)}</div>
                            </>
                          ) : (
                            <span className="dim small-2">—</span>
                          )}
                        </td>
                        <td>
                          {domain.staging_certificate ? (
                            <>
                              <div className="cell-mono">{domain.staging_certificate.serial.slice(0, 16)}…</div>
                              <div className="cell-sub num">{domain.staging_certificate.created_at.slice(0, 10)}</div>
                            </>
                          ) : (
                            <span className="dim small-2">—</span>
                          )}
                        </td>
                        <td>
                          <span className="cell-mono">{domain.renew_before_days ? `${domain.renew_before_days}d` : "auto"}</span>
                        </td>
                        <td className="ta-r">
                          <button
                            type="button"
                            className="copybtn"
                            aria-label={`Open ${domain.name}`}
                            onClick={() => openDrawer(domain.id)}
                          >
                            <Icon name="chev-r" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="card-foot">
                Let's Encrypt allows 5 identical production certificates per week per name set. Start with Test issue.
              </div>
            </>
          )}
        </div>
      ) : (
        <DnsTab creds={creds} onDelete={(cred) => setDeleteCred(cred)} onChanged={load} />
      )}

      {adding && (tab === "dns" ? (
        <AddCredentialDialog
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            toast("ok", "Credential saved as disabled", "Enable it to use it for issuance");
            await load();
          }}
        />
      ) : (
        <AddDomainDialog
          zones={zones}
          onClose={() => setAdding(false)}
          onCreated={async () => {
            setAdding(false);
            toast("ok", "Domain added", "Start with Test issue");
            await load();
          }}
        />
      ))}

      {drawerDomain && (
        <DomainDrawer
          domain={drawerDomain}
          runs={runs}
          onRefreshRuns={() => void openRuns(drawerDomain.id)}
          onTestIssue={() => void testIssue(drawerDomain)}
          onIssue={() => setPendingIssue(drawerDomain)}
          onDelete={() => setDeleteDomain(drawerDomain)}
          onPatch={async (body) => {
            const result = await updateCertDomain(drawerDomain.id, body);
            if (result.error) {
              toast("bad", "Domain not saved", result.error);
              return;
            }
            toast("ok", "Domain saved");
            await load();
          }}
          onClose={closeDrawer}
        />
      )}

      {pendingIssue && (
        <ConfirmDialog
          title="Issue production certificate"
          body="Requests a Let's Encrypt production certificate for this domain. Identical certificates are limited to 5 per week per name set."
          typed={pendingIssue.name}
          confirmLabel="Start production run"
          danger
          onClose={() => setPendingIssue(null)}
          onConfirm={() => {
            const domain = pendingIssue;
            setPendingIssue(null);
            void issue(domain, domain.name);
          }}
        />
      )}

      {deleteDomain && (
        <ConfirmDialog
          title={`Delete ${deleteDomain.name}?`}
          body="Removes the domain. Node assignments and issuance history are kept."
          confirmLabel="Delete domain"
          danger
          onClose={() => setDeleteDomain(null)}
          onConfirm={() => {
            const domain = deleteDomain;
            setDeleteDomain(null);
            void (async () => {
              const result = await deleteCertDomain(domain.id);
              if (result.error) {
                toast("bad", "Domain not deleted", result.error);
                return;
              }
              toast("ok", "Domain deleted");
              closeDrawer();
              await load();
            })();
          }}
        />
      )}

      {deleteCred && (
        <ConfirmDialog
          title={`Delete "${deleteCred.label}"?`}
          body={deleteCred.active ? "This credential is enabled. Issuance for its zones fails unless another enabled credential can read them." : "This credential is disabled."}
          confirmLabel="Delete credential"
          danger={deleteCred.active}
          onClose={() => setDeleteCred(null)}
          onConfirm={() => {
            const cred = deleteCred;
            setDeleteCred(null);
            void (async () => {
              const result = await deleteDnsCredential(cred.id);
              if (result.error) {
                toast("bad", "Credential not deleted", result.error);
                return;
              }
              toast("ok", "Credential deleted");
              await load();
            })();
          }}
        />
      )}
    </div>
  );
}

function zoneName(zones: ZoneOut[], zoneId: string): string {
  return zones.find((zone) => zone.id === zoneId)?.name ?? zoneId;
}

/* ---------- domains tab drawer --------------------------------------------- */

function DomainDrawer({
  domain,
  runs,
  onRefreshRuns,
  onTestIssue,
  onIssue,
  onDelete,
  onPatch,
  onClose,
}: {
  domain: CertDomainOut;
  runs: CertRunOut[] | null;
  onRefreshRuns: () => void;
  onTestIssue: () => void;
  onIssue: () => void;
  onDelete: () => void;
  onPatch: (body: { status?: string; renew_before_days?: number | null }) => Promise<void>;
  onClose: () => void;
}) {
  const [renew, setRenew] = useState(domain.renew_before_days === null ? "" : String(domain.renew_before_days));
  const [status, setStatus] = useState(domain.status);
  const [pemFor, setPemFor] = useState<{ id: string; anchor: HTMLElement } | null>(null);

  const saveSettings = async () => {
    const parsed = renew.trim() === "" ? null : Number.parseInt(renew, 10);
    await onPatch({
      status,
      renew_before_days: parsed !== null && Number.isFinite(parsed) ? parsed : null,
    });
  };

  return (
    <Drawer
      eyebrow="certificate domain"
      title={domain.name}
      onClose={onClose}
      titleExtra={
        <div className="row" style={{ gap: 9, flexWrap: "wrap" }}>
          {domain.status === "active" ? <span className="pill pill-ok">active</span> : <span className="pill pill-warn">paused</span>}
          {domain.include_wildcard && <span className="pill pill-plain">wildcard</span>}
        </div>
      }
      description={
        <>
          <span>profile <span className="mono">{domain.acme_profile}</span></span>
          <span className="sep">·</span>
          <span>{domain.renew_before_days ? `renews ${domain.renew_before_days}d before expiry` : "renews at one third of lifetime"}</span>
        </>
      }
    >

      {domain.last_error && (
        <div className="note note-danger">
          <Icon name="alert" />
          <div className="body">
            <strong className="ttl">Last production run failed</strong>
            <div className="codeblock mt-8" style={{ maxHeight: 120, color: "var(--danger-fg)" }}>
              <pre>{domain.last_error}</pre>
            </div>
            <div className="mt-4" style={{ fontSize: 12, opacity: 0.9 }}>
              Common causes are DNS token scope and CAA records. See the run's phase below. Each retry counts toward the
              weekly limit.
            </div>
          </div>
        </div>
      )}

      <div className="sect">
        <span className="eyebrow">Issuance</span>
        <div className="card">
          <div className="card-body" style={{ paddingTop: 14, display: "grid", gap: 12 }}>
            <div className="steps">
              <div className="step-row">
                <span className="n">A</span>
                <div className="t">
                  <strong>Test issue</strong> runs the full ACME flow against staging and checks DNS and CAA.
                  <span className="dim">Staging certificates expire after 7 days.</span>
                </div>
              </div>
              <div className="step-row">
                <span className="n">B</span>
                <div className="t">
                  <strong>Issue production</strong> requests a Let's Encrypt production certificate.
                  <span className="dim">Limit: 5 identical certificates per week per name set.</span>
                </div>
              </div>
            </div>
            <div className="row">
              <button className="btn btn-secondary" type="button" onClick={onTestIssue}>
                <Icon name="shield" />
                Test issue
              </button>
              <span className="spacer" />
              <button className="btn btn-primary" type="button" onClick={onIssue}>
                Issue production…
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="sect">
        <span className="eyebrow">Runs</span>
        <div className="card">
          <div className="card-head">
            <button type="button" className="btn-icon" aria-label="Refresh runs" onClick={onRefreshRuns}>
              <Icon name="refresh" />
            </button>
          </div>
          {runs === null ? (
            <div style={{ padding: "0 18px 16px" }}>
              <div className="skel skel-row" />
            </div>
          ) : runs.length === 0 ? (
            <div className="card-body">
              <p className="small-2 muted">No runs recorded yet.</p>
            </div>
          ) : (
            <div className="tl" style={{ padding: "6px 18px 6px" }}>
              {runs.map((run) => (
                <RunRow key={run.id} run={run} />
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="sect">
        <span className="eyebrow">Certificates</span>
        <div className="card">
          {domain.production_certificate === null && domain.staging_certificate === null ? (
            <div className="card-body">
              <p className="small-2 muted">No certificate issued for this domain yet.</p>
            </div>
          ) : (
            <div className="scroll-x">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Environment</th>
                    <th>Serial</th>
                    <th>Valid</th>
                    <th className="ta-r">PEM</th>
                  </tr>
                </thead>
                <tbody>
                  {[domain.production_certificate, domain.staging_certificate]
                    .filter((summary) => summary !== null)
                    .map((summary) => (
                      <tr key={summary!.id}>
                        <td>
                          {summary!.environment === "production" ? (
                            <span className="pill pill-outline">production</span>
                          ) : (
                            <span className="pill pill-info">staging</span>
                          )}
                        </td>
                        <td>
                          <span className="cell-mono" style={{ display: "block" }}>
                            {summary!.serial.slice(0, 18)}…
                          </span>
                          <span className="cell-mono" style={{ display: "block" }} title={summary!.fingerprint_sha256}>
                            {summary!.fingerprint_sha256.slice(0, 18)}…
                          </span>
                        </td>
                        <td>
                          <span className="cell-mono num" style={{ fontSize: 12 }}>
                            {`${summary!.not_before.slice(0, 10)} → ${summary!.not_after.slice(0, 10)}`}
                          </span>
                        </td>
                        <td className="ta-r">
                          <button
                            type="button"
                            className="copybtn"
                            aria-label="Download PEM"
                            onClick={(event) => setPemFor({ id: summary!.id, anchor: event.currentTarget })}
                          >
                            <Icon name="dl" />
                            PEM
                            <Icon name="chev-d" />
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="card-foot">
            Download <span className="mono">cert</span>, <span className="mono">chain</span>,{" "}
            <span className="mono">fullchain</span> or <span className="mono">key</span>.
          </div>
        </div>
      </div>

      <div className="sect">
        <span className="eyebrow">Domain settings</span>
        <div className="card">
          <div className="card-body form-grid" style={{ paddingTop: 14 }}>
            <Field label="Renewal window" htmlFor="dd-renew">
              <div className="row">
                <input
                  id="dd-renew"
                  className="input"
                  style={{ maxWidth: 140 }}
                  inputMode="numeric"
                  value={renew}
                  onChange={(event) => setRenew(event.target.value)}
                />
                <span className="help" style={{ alignSelf: "center" }}>
                  Days before expiry. Leave empty to renew at one third of the certificate lifetime.
                </span>
              </div>
            </Field>
            <Field label="Status">
              <div className="seg" role="group" aria-label="Domain status">
                <button type="button" aria-pressed={status === "active"} onClick={() => setStatus("active")}>
                  Active
                </button>
                <button type="button" aria-pressed={status === "paused"} onClick={() => setStatus("paused")}>
                  Paused
                </button>
              </div>
              <span className="help">Paused: renewals stop and existing certificates stay.</span>
            </Field>
            <div className="row">
              <span className="spacer" />
              <button className="btn btn-secondary btn-sm" type="button" onClick={() => void saveSettings()}>
                Save settings
              </button>
            </div>
          </div>
          <div className="card-foot row">
            <span className="spacer" />
            <button
              type="button"
              className="copybtn"
              style={{ color: "var(--danger-fg)", height: 27, padding: "0 8px", borderRadius: 6 }}
              onClick={onDelete}
            >
              Delete domain
            </button>
          </div>
        </div>
      </div>

      {pemFor && (
        <Menu
          anchor={pemFor.anchor}
          onClose={() => setPemFor(null)}
          items={(["cert", "chain", "fullchain", "key"] as const).map((file) => ({
            icon: "dl" as const,
            label: `Download .${file}.pem`,
            onSelect: () => {
              void downloadCertificateArtifact(pemFor.id, file).then(
                () => toast("ok", "Download started", `${file}.pem`),
                () => toast("bad", "Download failed"),
              );
            },
          }))}
        />
      )}
    </Drawer>
  );
}

function RunRow({ run }: { run: CertRunOut }) {
  const ok = run.status === "succeeded";
  const failed = run.status === "failed";
  const running = !ok && !failed;
  return (
    <div className={`tl-row${ok ? " is-run" : failed ? " is-fail" : " is-run-running"}`}>
      <div className="rail">
        <span className="node" />
        <span className="line" />
      </div>
      <div className="ct">
        <div className="l1">
          {ok && (
            <span className="pill pill-ok">
              <Icon name="check" className="ic" />
              ok
            </span>
          )}
          {failed && (
            <span className="pill pill-danger">
              <Icon name="alert" className="ic" />
              failed
            </span>
          )}
          {running && (
            <span className="pill pill-info">
              <span className="dot" />
              running
            </span>
          )}
          <span className="pill pill-plain" style={{ fontSize: 12 }}>
            {run.environment}
          </span>
          <span className="small-2 dim">· {run.trigger}</span>
        </div>
        <div className="l2 num">
          {iso(run.started_at)} → {iso(run.finished_at)}
        </div>
        {run.error && (
          <div className="codeblock mt-8" style={{ maxHeight: 96 }}>
            <pre>{run.error}</pre>
          </div>
        )}
        {run.steps.length > 0 && (
          <details className="uuid-disc mt-8">
            <summary className="small-2 muted">Phases</summary>
            <div className="cell-sub mt-4" style={{ lineHeight: 1.7 }}>
              {run.steps.map((step) => `${step.phase} ${iso(step.at)}`).join("  ·  ")}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

function iso(value: string | null): string {
  if (!value) return "—";
  return value.replace("T", " ").slice(0, 16);
}

/* ---------- DNS credentials tab -------------------------------------------- */

function DnsTab({
  creds,
  onDelete,
  onChanged,
}: {
  creds: DnsCredentialOut[] | null;
  onDelete: (cred: DnsCredentialOut) => void;
  onChanged: () => Promise<void>;
}) {
  const setEnabled = async (cred: DnsCredentialOut, enabled: boolean) => {
    const result = enabled
      ? await activateDnsCredential(cred.id)
      : await deactivateDnsCredential(cred.id);
    if (result.error) {
      toast("bad", enabled ? "Enable failed" : "Disable failed", result.error);
      return;
    }
    toast(
      "ok",
      enabled ? "Credential enabled" : "Credential disabled",
      enabled ? "Issuance can use it for its zones" : "Issuance no longer uses it",
    );
    await onChanged();
  };

  return (
    <div className="stack">
      <div className="card">
        <div className="card-head">
          <span className="title">Stored credentials</span>
        </div>
        {creds === null ? (
          <div style={{ padding: "0 18px 16px" }}>
            <div className="skel skel-row" />
          </div>
        ) : creds.length === 0 ? (
          <div className="card-body">
            <p className="small-2 muted">
              No stored credential — issuance fails with "no DNS credential configured" until one is saved and enabled.
            </p>
          </div>
        ) : (
          <>
            <div className="scroll-x">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Label</th>
                    <th>State</th>
                    <th>Created</th>
                    <th>Updated</th>
                    <th className="ta-r">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {creds.map((cred) => (
                    <tr key={cred.id}>
                      <td>
                        <span className="cell-main">{cred.label}</span>
                      </td>
                      <td>
                        {cred.active ? (
                          <span className="pill pill-ok">
                            <span className="dot" />
                            enabled
                          </span>
                        ) : (
                          <span className="pill pill-plain">disabled</span>
                        )}
                      </td>
                      <td className="cell-mono">{fmtTimestamp(cred.created_at)}</td>
                      <td className="cell-mono">{fmtTimestamp(cred.updated_at)}</td>
                      <td className="ta-r">
                        <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
                          <button
                            className="btn btn-secondary btn-sm"
                            type="button"
                            onClick={() => void setEnabled(cred, !cred.active)}
                          >
                            {cred.active ? "Disable" : "Enable"}
                          </button>
                          <button
                            type="button"
                            className="copybtn"
                            style={{ color: "var(--danger-fg)" }}
                            aria-label={`Delete ${cred.label}`}
                            onClick={() => onDelete(cred)}
                          >
                            <Icon name="trash" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card-foot">
              Verify reports how many zones the token can read. Enable every credential whose zones hold certificate names.
            </div>
          </>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <span className="title">The three-step flow</span>
        </div>
        <div className="card-body" style={{ paddingTop: 12 }}>
          <div className="steps dns-steps">
            <div className="step-row">
              <span className="n">1</span>
              <div className="t">
                <strong>Verify</strong> checks the token against Cloudflare and counts its readable zones.
              </div>
            </div>
            <div className="step-row">
              <span className="n">2</span>
              <div className="t">
                <strong>Save</strong> stores the credential as disabled.
              </div>
            </div>
            <div className="step-row">
              <span className="n">3</span>
              <div className="t">
                <strong>Enable</strong> makes it available to issuance. Any number can be enabled at once; each zone is
                served by an enabled credential that can read it.
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="note note-warn">
        <Icon name="alert" />
        <div className="body" style={{ fontSize: 12.5 }}>
          Scope each token to the zones that hold certificate names, with Zone.DNS Edit and Zone Read permissions.
        </div>
      </div>
    </div>
  );
}

/* ---------- dialogs --------------------------------------------------------- */

function AddDomainDialog({
  zones,
  onClose,
  onCreated,
}: {
  zones: ZoneOut[];
  onClose: () => void;
  onCreated: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [wildcard, setWildcard] = useState(false);
  const [renewDays, setRenewDays] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = name.trim().toLowerCase();
    if (!/^(\*\.)?([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(value)) {
      setError("A lowercase hostname like node1.example.com, or *.example.com");
      return;
    }
    setBusy(true);
    setError(null);
    const parsedDays = renewDays.trim() === "" ? null : Number.parseInt(renewDays, 10);
    const result = await createCertDomain({
      name: value,
      ...(zoneId ? { zone_id: zoneId } : {}),
      include_wildcard: wildcard,
      renew_before_days: parsedDays !== null && Number.isFinite(parsedDays) ? parsedDays : null,
    });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    await onCreated();
  };

  return (
    <Modal
      title="Add certificate domain"
      width={470}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="add-domain-form" className="btn btn-primary" disabled={busy}>
            {busy ? "Creating…" : "Add domain"}
          </button>
        </>
      }
    >
      <form id="add-domain-form" className="form-grid" onSubmit={submit}>
        <Field label="Domain name" htmlFor="ad-name" error={error ?? undefined}>
          <input
            id="ad-name"
            className={`input input-mono${error ? " is-invalid" : ""}`}
            placeholder="node1.example.com"
            value={name}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setName(event.target.value)}
          />
          <span className="help">
            Lowercase hostname, or <span className="mono">*.example.com</span> for a wildcard.
          </span>
        </Field>
        <Field label="Zone" htmlFor="ad-zone">
          <select id="ad-zone" className="select" value={zoneId} disabled={zones.length === 0} onChange={(event) => setZoneId(event.target.value)}>
            <option value="">auto-detect</option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name} · {zone.credential_label}
              </option>
            ))}
          </select>
          <span className="help">From the enabled DNS credentials' zones.</span>
        </Field>
        <label className="check">
          <input type="checkbox" checked={wildcard} onChange={(event) => setWildcard(event.target.checked)} />
          <span className="grow">
            <span className="lbl">Include wildcard</span>
            <span className="sub">
              adds <span className="mono">*.name</span> to the SANs
            </span>
          </span>
        </label>
        <Field label={<>Renew before <span className="dim" style={{ fontWeight: 400 }}>optional</span></>} htmlFor="ad-renew">
          <input
            id="ad-renew"
            className="input"
            inputMode="numeric"
            placeholder="automatic"
            style={{ maxWidth: 160 }}
            value={renewDays}
            onChange={(event) => setRenewDays(event.target.value)}
          />
          <span className="help">1–90 days before expiry. Leave empty to renew at one third of the certificate lifetime.</span>
        </Field>
      </form>
    </Modal>
  );
}

function AddCredentialDialog({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [token, setToken] = useState("");
  const [label, setLabel] = useState("");
  const [verified, setVerified] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [busy, setBusy] = useState(false);

  const check = async () => {
    if (!token.trim()) {
      setInvalid(true);
      toast("bad", "Paste a token first");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await verifyDnsToken(token.trim());
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    setVerified(result.data?.zones ?? 0);
  };

  const save = async () => {
    if (!token.trim()) {
      setInvalid(true);
      toast("bad", "Paste a token first");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await saveDnsCredential({ label: label.trim() || "untitled", token: token.trim() });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    await onSaved();
  };

  return (
    <Modal
      title="Add DNS credential"
      width={500}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>
            Save credential
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Cloudflare API token" htmlFor="dn-token" error={error ?? undefined}>
          <textarea
            id="dn-token"
            className={`textarea input-mono${invalid ? " is-invalid" : ""}`}
            rows={3}
            placeholder="zone DNS edit + zone read, scoped to the certificate zone"
            value={token}
            spellCheck={false}
            onChange={(event) => setToken(event.target.value)}
          />
          <span className="help">The token is stored sealed.</span>
        </Field>
        <div className="row">
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void check()}>
            <Icon name="shield" />
            Verify
          </button>
          {verified !== null && (
            <span className="small-2" style={{ color: "var(--ok-fg)", display: "inline-flex", alignItems: "center", gap: 5 }}>
              <Icon name="check" style={{ width: 12, height: 12 }} />
              Token verified. It can read {verified} zone{verified === 1 ? "" : "s"}.
            </span>
          )}
        </div>
        <Field label="Label" htmlFor="dn-label">
          <input
            id="dn-label"
            className="input"
            placeholder="ops-2026-12"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
        </Field>
      </div>
    </Modal>
  );
}
