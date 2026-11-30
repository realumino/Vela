/**
 * The certificate management page: zones, domains, issuance, runs, certs.
 *
 * WHY one page for the whole subsystem: the operator's flow is linear —
 * create a domain, verify with a test issuance, then issue for real — and
 * every step reads the same two resources (domains, runs). Splitting it
 * into pages would add navigation without removing a field.
 */
import { useCallback, useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";

import {
  createCertDomain,
  deleteCertDomain,
  issueCertDomain,
  listCertDomainRuns,
  listCertDomains,
  listZones,
  testIssueCertDomain,
} from "../api";
import Badge from "../components/Badge";
import ConfirmButton from "../components/ConfirmButton";
import CopyButton from "../components/CopyButton";
import DnsCredentialCard from "../components/DnsCredentialCard";
import DownloadButton from "../components/DownloadButton";
import Drawer from "../components/Drawer";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Modal from "../components/Modal";
import { inputClass, primaryButton, selectClass } from "../components/styles";
import type {
  CertDomainOut,
  CertRunOut,
  CertificateSummaryOut,
  ZoneOut,
} from "../types";
import { certTone, daysUntilIso, expiryText } from "../lib/cert";

export default function CertificatesPage() {
  const [domains, setDomains] = useState<CertDomainOut[] | null>(null);
  const [zones, setZones] = useState<ZoneOut[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [runView, setRunView] = useState<{ domainId: string; runs: CertRunOut[] } | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    const [domainResult, zoneResult] = await Promise.all([
      listCertDomains(),
      listZones().catch(() => ({ data: null, error: null, status: 0 })),
    ]);
    if (domainResult.error) {
      setError(domainResult.error);
      setDomains([]);
      return;
    }
    setError(null);
    setDomains(domainResult.data ?? []);
    if (zoneResult.data) {
      setZones(zoneResult.data);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openRuns = useCallback(async (domainId: string) => {
    const result = await listCertDomainRuns(domainId);
    if (result.data) {
      setRunView({ domainId, runs: result.data });
    }
  }, []);

  return (
    <>
      <div className="vela-pagehead">
        <div className="vela-pagehead__text">
          <h1 className="vela-pagehead__title">Certificates</h1>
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
            Add domain
          </button>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="cert-body">
        <DnsCredentialCard />

        <div className="vela-toolbar">
          <span className="vela-toolbar__meta">
            {domains === null
              ? "Loading…"
              : `${domains.length} domain${domains.length === 1 ? "" : "s"}`}
          </span>
          <span className="vela-toolbar__meta">
            Production and staging certificates
          </span>
        </div>

        <div className="vela-banner vela-banner--info" role="note">
          <Icon name="info" />
          <span>
            Production issuance is capped at 5 identical certificates per week
            (50 per registered domain). Staging certificates are swept 7 days
            after issuance.
          </span>
        </div>

        {domains === null ? (
          <EmptyState>Loading cert domains…</EmptyState>
        ) : domains.length === 0 ? (
          <EmptyState>No cert domains yet — add the first one.</EmptyState>
        ) : (
          <DomainTable
            domains={domains}
            onChanged={() => void load()}
            onOpenRuns={openRuns}
          />
        )}
      </div>

      {adding && (
        <CreateDomainDialog
          zones={zones}
          onClose={() => setAdding(false)}
          onCreated={() => {
            setAdding(false);
            void load();
          }}
        />
      )}

      {runView && (
        <RunsDrawer
          domainId={runView.domainId}
          runs={runView.runs}
          onRefresh={() => void openRuns(runView.domainId)}
          onClose={() => setRunView(null)}
        />
      )}
    </>
  );
}

/** Create a cert domain; the zone picker is optional (the server resolves). */
function CreateDomainDialog({
  zones,
  onClose,
  onCreated,
}: {
  zones: ZoneOut[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [wildcard, setWildcard] = useState(false);
  const [renewDays, setRenewDays] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const parsedDays = renewDays.trim() === "" ? null : Number.parseInt(renewDays, 10);
    const result = await createCertDomain({
      name: name.trim(),
      ...(zoneId ? { zone_id: zoneId } : {}),
      include_wildcard: wildcard,
      renew_before_days:
        parsedDays !== null && Number.isFinite(parsedDays) ? parsedDays : null,
    });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    onCreated();
  };

  return (
    <Modal
      title="Add cert domain"
      description="The plane resolves the zone from the DNS token unless one is picked."
      icon="shield-check"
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
            form="add-domain-form"
            className={primaryButton}
            disabled={busy || !name.trim()}
          >
            {busy ? "Creating…" : "Create domain"}
          </button>
        </>
      }
    >
      <form id="add-domain-form" className="vela-stack" onSubmit={submit}>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Field
          label="Domain"
          hint="A lowercase hostname; a leading '*.' issues a wildcard SAN."
        >
          <input
            className={inputClass}
            placeholder=" "
            value={name}
            autoComplete="off"
            spellCheck="false"
            onChange={(event) => setName(event.target.value)}
            aria-label="Domain"
          />
        </Field>
        <Field
          label="Zone"
          hint={
            zones.length === 0
              ? "No zones known — the server resolves the zone from the DNS token."
              : "Optional — auto-detect is the default."
          }
        >
          <select
            className={selectClass}
            value={zoneId}
            disabled={zones.length === 0}
            onChange={(event) => setZoneId(event.target.value)}
          >
            <option value="">auto-detect</option>
            {zones.map((zone) => (
              <option key={zone.id} value={zone.id}>
                {zone.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Renew days" hint="Empty = one third of the lifetime.">
          <input
            className={`${inputClass} vela-field__input--mono`}
            placeholder=" "
            value={renewDays}
            onChange={(event) => setRenewDays(event.target.value)}
            inputMode="numeric"
          />
        </Field>
        <div className="dns-check">
          <label className="vela-check vela-label-large">
            <input
              type="checkbox"
              checked={wildcard}
              onChange={(event) => setWildcard(event.target.checked)}
            />
            <span>Include wildcard SAN</span>
          </label>
        </div>
      </form>
    </Modal>
  );
}

/** One row per cert domain with issuance actions and both expiry columns. */
function DomainTable({
  domains,
  onChanged,
  onOpenRuns,
}: {
  domains: CertDomainOut[];
  onChanged: () => void;
  onOpenRuns: (domainId: string) => void;
}) {
  const [confirming, setConfirming] = useState<CertDomainOut | null>(null);
  const [filesFor, setFilesFor] = useState<CertDomainOut | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (
    action: "issue" | "test-issue" | "delete",
    domain: CertDomainOut,
    confirm?: string,
  ) => {
    setError(null);
    const result =
      action === "issue"
        ? await issueCertDomain(domain.id, confirm ?? "")
        : action === "test-issue"
          ? await testIssueCertDomain(domain.id)
          : await deleteCertDomain(domain.id);
    if (result.error) {
      setError(`${domain.name}: ${result.error}`);
      return;
    }
    if (action !== "delete") {
      await onOpenRuns(domain.id);
    }
    onChanged();
  };

  return (
    <div className="vela-card cert-tablecard">
      <div className="vela-card__body vela-card__body--flush">
        <div className="vela-tablewrap">
          <table className="vela-table vela-table--fixed cert-table">
            <caption className="cert-caption">
              ACME domains with production and staging expiry, status and the
              last recorded error
            </caption>
            <thead>
              <tr>
                <th scope="col" className="vela-table__first cert-col--domain">
                  Domain
                </th>
                <th scope="col" className="cert-col--prod">
                  Production
                </th>
                <th scope="col" className="cert-col--stage">
                  Staging
                </th>
                <th scope="col" className="cert-col--status">
                  Status
                </th>
                <th scope="col" className="cert-col--error">
                  Last error
                </th>
                <th scope="col" className="vela-cell--actions cert-col--actions">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {domains.map((domain) => (
                <tr key={domain.id}>
                  <td className="vela-table__first">
                    <span className="vela-title-small cert-domain" title={domain.name}>
                      {domain.name}
                    </span>
                  </td>
                  <td>
                    <ExpiryCell summary={domain.production_certificate} />
                  </td>
                  <td>
                    <ExpiryCell summary={domain.staging_certificate} />
                  </td>
                  <td>
                    <Badge tone={domain.status === "active" ? "ok" : "idle"}>
                      {domain.status}
                    </Badge>
                  </td>
                  <td>
                    {domain.last_error ? (
                      <span className="cert-err">{domain.last_error}</span>
                    ) : (
                      <span className="cert-dash">—</span>
                    )}
                  </td>
                  <td className="vela-cell--actions">
                    <div className="cert-actions">
                      <button
                        type="button"
                        className="vela-btn vela-btn--filled vela-btn--sm"
                        onClick={() => setConfirming(domain)}
                      >
                        Issue
                      </button>
                      <button
                        type="button"
                        className="vela-btn vela-btn--text vela-btn--sm"
                        onClick={() => void act("test-issue", domain)}
                      >
                        Test issue
                      </button>
                      <button
                        type="button"
                        className="vela-btn vela-btn--text vela-btn--sm"
                        onClick={() => onOpenRuns(domain.id)}
                      >
                        Runs
                      </button>
                      <button
                        type="button"
                        className="vela-iconbtn vela-iconbtn--sm"
                        aria-label={`Certificate files for ${domain.name}`}
                        aria-haspopup="dialog"
                        onClick={() => setFilesFor(domain)}
                      >
                        <Icon name="download" />
                      </button>
                      <ConfirmButton
                        className="vela-iconbtn vela-iconbtn--sm"
                        ariaLabel={`Delete ${domain.name}`}
                        message={`Delete cert domain ${domain.name}? Nodes lose access on their next sync.`}
                        onConfirm={() => void act("delete", domain)}
                      >
                        <Icon name="trash-2" />
                      </ConfirmButton>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {error && (
          <div className="vela-card__body">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
        <p className="vela-card__note">
          Production issuance asks you to type the domain name to confirm;
          staging certificates are never renewed.
        </p>
      </div>
      {confirming && (
        <IssueConfirmDialog
          domain={confirming}
          onConfirm={(confirm) => {
            setConfirming(null);
            void act("issue", confirming, confirm);
          }}
          onClose={() => setConfirming(null)}
        />
      )}
      {filesFor && (
        <CertificateFilesDialog
          domain={filesFor}
          onClose={() => setFilesFor(null)}
        />
      )}
    </div>
  );
}

/** One expiry cell; staging rows are labeled untrusted. */
function ExpiryCell({
  summary,
}: {
  summary: CertDomainOut["production_certificate"];
}) {
  if (!summary) {
    return <span className="cert-dash">—</span>;
  }
  const days = daysUntilIso(summary.not_after);
  return (
    <span className="cert-env">
      <Badge tone={certTone(days)}>{expiryText(days)}</Badge>
      {summary.environment === "staging" && (
        <span className="vela-badge vela-badge--outline">staging</span>
      )}
    </span>
  );
}

/** Production issuance requires typing the exact domain name. */
function IssueConfirmDialog({
  domain,
  onConfirm,
  onClose,
}: {
  domain: CertDomainOut;
  onConfirm: (confirm: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const ready = text.trim() === domain.name;
  return (
    <Modal
      title={`Issue production certificate for ${domain.name}`}
      description="This issues a Let's Encrypt production certificate — rate limits apply. Type the domain name to confirm."
      icon="shield-check"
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
            type="button"
            className={primaryButton}
            disabled={!ready}
            onClick={() => onConfirm(text.trim())}
          >
            Issue production
          </button>
        </>
      }
    >
      <div className="vela-banner vela-banner--warning" role="note">
        <Icon name="alert-triangle" />
        <span>
          Let&apos;s Encrypt allows 5 identical certificates per week for this
          name set; failed validations count against a separate limit.
        </span>
      </div>
      <Field label="Type the domain name to confirm">
        <input
          className={inputClass}
          placeholder=" "
          value={text}
          autoComplete="off"
          spellCheck="false"
          onChange={(event) => setText(event.target.value)}
          aria-label="Type the domain name to confirm"
        />
      </Field>
      <p className="vela-body-small vela-muted">
        Must match the domain exactly; it is the confirmation.
      </p>
    </Modal>
  );
}

/** Both environments' file metadata and downloads, one card each. */
function CertificateFilesDialog({
  domain,
  onClose,
}: {
  domain: CertDomainOut;
  onClose: () => void;
}) {
  const summaries = [
    domain.production_certificate,
    domain.staging_certificate,
  ].filter((summary): summary is CertificateSummaryOut => summary !== null);

  return (
    <Modal
      title="Certificate files"
      description={`${domain.name} · downloads save as {certificate-id}.{file}.pem`}
      icon="file-lock"
      onClose={onClose}
      wide
      footer={
        <>
          {summaries[0] && (
            <CopyButton
              text={summaries[0].fingerprint_sha256}
              label="Copy fingerprint"
            />
          )}
          <button
            type="button"
            className="vela-btn vela-btn--filled"
            onClick={onClose}
          >
            Done
          </button>
        </>
      }
    >
      {summaries.length === 0 ? (
        <EmptyState>No certificate issued for this domain yet.</EmptyState>
      ) : (
        summaries.map((summary) => (
          <CertificatePanel key={summary.id} summary={summary} />
        ))
      )}
    </Modal>
  );
}

/** One environment's metadata and its four PEM downloads. */
function CertificatePanel({ summary }: { summary: CertificateSummaryOut }) {
  return (
    <section className="vela-card">
      <div className="vela-card__head">
        <h3 className="vela-card__title">
          {summary.environment === "production" ? "Production" : "Staging"}
        </h3>
        <span
          className={
            summary.environment === "production"
              ? "vela-badge vela-badge--success"
              : "vela-badge vela-badge--warning"
          }
        >
          current
        </span>
      </div>
      <div className="vela-card__body">
        <div className="cert-detail">
          <div className="cert-detail__row">
            <span className="cert-detail__label">Serial</span>
            <span className="cert-detail__value">{shortText(summary.serial)}</span>
          </div>
          <div className="cert-detail__row">
            <span className="cert-detail__label">SHA-256 fingerprint</span>
            <span className="cert-detail__value" title={summary.fingerprint_sha256}>
              {shortText(summary.fingerprint_sha256)}
            </span>
          </div>
          <div className="cert-detail__row">
            <span className="cert-detail__label">SANs</span>
            <span className="cert-detail__value">{summary.sans.join(", ")}</span>
          </div>
          <div className="cert-detail__row">
            <span className="cert-detail__label">Validity</span>
            <span className="cert-detail__value">
              {summary.not_before} → {summary.not_after}
            </span>
          </div>
          <div className="cert-detail__row">
            <span className="cert-detail__label">Profile</span>
            <span className="cert-detail__value">{summary.profile}</span>
          </div>
        </div>
        <div className="cert-downloads pt-4">
          {(["cert", "chain", "fullchain", "key"] as const).map((file) => (
            <DownloadButton
              key={file}
              certificateId={summary.id}
              file={file}
              className="vela-btn vela-btn--outlined vela-btn--sm"
            >
              {file}
            </DownloadButton>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The first eight characters, for serials and fingerprints. */
function shortText(value: string): string {
  return value.length > 18 ? `${value.slice(0, 18)}…` : value;
}

/** The runs drawer: status/phase/error verbatim, newest first. */
function RunsDrawer({
  domainId,
  runs,
  onRefresh,
  onClose,
}: {
  domainId: string;
  runs: CertRunOut[];
  onRefresh: () => void;
  onClose: () => void;
}) {
  return (
    <Drawer
      title="Issue runs"
      description={
        runs.length > 0
          ? `${runs[0].domain_name} · production and staging attempts, newest first`
          : `domain ${domainId.slice(0, 8)}…`
      }
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="vela-btn vela-btn--text"
            onClick={onRefresh}
          >
            <Icon name="refresh-cw" />
            Refresh
          </button>
          <button
            type="button"
            className="vela-btn vela-btn--filled"
            onClick={onClose}
          >
            Done
          </button>
        </>
      }
    >
      {runs.length === 0 ? (
        <EmptyState>No runs recorded yet.</EmptyState>
      ) : (
        runs.map((run) => (
          <div key={run.id} className="cert-run">
            <div className="cert-run__meta">
              <Badge
                tone={
                  run.status === "succeeded"
                    ? "ok"
                    : run.status === "failed"
                      ? "bad"
                      : "warn"
                }
              >
                {run.status}
              </Badge>
              <span className="vela-mono">{run.phase || "—"}</span>
              <span>
                {run.trigger} · {run.environment}
              </span>
              <span>{run.created_at}</span>
            </div>
            {run.error && <p className="cert-run__error">{run.error}</p>}
            <pre className="vela-code">{stepChain(run)}</pre>
          </div>
        ))
      )}
    </Drawer>
  );
}

/** The recorded phases as one arrow chain, or a dash when none exist. */
function stepChain(run: CertRunOut): ReactNode {
  return run.steps.length === 0
    ? "no steps recorded"
    : run.steps.map((step) => step.phase).join(" → ");
}
