/**
 * The pure derivations behind the overview page: the four stat cards, the
 * attention list, and the plane facts card.
 *
 * WHY pure functions: the page fans out over list + per-node sync
 * responses, and a missing response must degrade one card, not the page;
 * the joins and copy rules are the logic worth testing without a browser.
 */

import type {
  AdminKeyOut,
  CertDomainOut,
  DnsCredentialOut,
  NamingOut,
  NodeOut,
  NodeSyncOut,
  UserOut,
} from "../types";
import { fleetRows, type FleetRow } from "./fleet";
import { daysUntilIso } from "./cert";
import { relativeTime } from "./format";

/** One stat card in the strip: the big value and its dot-marked detail line. */
export interface StatCard {
  value: string;
  detail: string;
  dot: "ok" | "warn" | "bad" | "idle";
}

/** Dot semantics: bad when something failed, warn when something waits, else ok. */
function worstDot(parts: Array<"ok" | "warn" | "bad">): StatCard["dot"] {
  if (parts.includes("bad")) return "bad";
  if (parts.includes("warn")) return "warn";
  return "ok";
}

/* ---------- stat strip ----------------------------------------------------- */

/** WHAT: the three-way user state the tables show (disabled wins, then expiry). */
export function userState(
  user: Pick<UserOut, "status" | "expire">,
  now = Date.now(),
): "active" | "disabled" | "expired" {
  if (user.status === "disabled") return "disabled";
  if (user.expire !== null && user.expire * 1000 < now) return "expired";
  return "active";
}

export function nodeStats(rows: FleetRow[]): StatCard {
  const counts = { inSync: 0, drifted: 0, unhealthy: 0, pending: 0 };
  for (const row of rows) {
    if (row.state === "in-sync") counts.inSync += 1;
    else if (row.state === "drifted") counts.drifted += 1;
    else if (row.state === "error") counts.unhealthy += 1;
    else if (row.state === "pending") counts.pending += 1;
  }
  if (rows.length === 0) {
    return { value: "0", detail: "no nodes yet", dot: "idle" };
  }
  const detail = [
    counts.inSync > 0 ? `${counts.inSync} in sync` : "",
    counts.drifted > 0 ? `${counts.drifted} drifted` : "",
    counts.unhealthy > 0 ? `${counts.unhealthy} unhealthy` : "",
    counts.pending > 0 ? `${counts.pending} pending` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    value: String(rows.length),
    detail: detail || "no sync reports yet",
    dot: worstDot([counts.unhealthy > 0 ? "bad" : "ok", counts.drifted + counts.pending > 0 ? "warn" : "ok"]),
  };
}

export function userStats(users: UserOut[], now = Date.now()): StatCard {
  const counts = { active: 0, expired: 0, disabled: 0 };
  for (const user of users) {
    if (user.status === "disabled") counts.disabled += 1;
    else if (user.expire !== null && user.expire * 1000 < now) counts.expired += 1;
    else counts.active += 1;
  }
  if (users.length === 0) {
    return { value: "0", detail: "no users yet", dot: "idle" };
  }
  const detail = [
    counts.active > 0 ? `${counts.active} active` : "",
    counts.expired > 0 ? `${counts.expired} expired` : "",
    counts.disabled > 0 ? `${counts.disabled} disabled` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return { value: String(users.length), detail: detail || "no users yet", dot: "ok" };
}

export function certStats(domains: CertDomainOut[], now = new Date()): StatCard {
  if (domains.length === 0) {
    return { value: "0", detail: "no certificate domains yet", dot: "idle" };
  }
  let soonest: number | null = null;
  for (const domain of domains) {
    if (!domain.production_certificate) continue;
    const days = daysUntilIso(domain.production_certificate.not_after, now);
    if (days !== null && (soonest === null || days < soonest)) soonest = days;
  }
  if (soonest === null) {
    return { value: String(domains.length), detail: "no production certificates yet", dot: "idle" };
  }
  return {
    value: String(domains.length),
    detail: soonest <= 0 ? "a production certificate has expired" : `next expiry in ${soonest} day${soonest === 1 ? "" : "s"}`,
    dot: soonest <= 14 ? "warn" : "ok",
  };
}

export function actionStats(syncs: NodeSyncOut[]): StatCard {
  const counts = { pending: 0, ok: 0, failed: 0 };
  let total = 0;
  for (const sync of syncs) {
    for (const action of sync.actions) {
      total += 1;
      counts[action.state] += 1;
    }
  }
  if (total === 0) {
    return { value: "0", detail: "no actions requested", dot: "idle" };
  }
  const detail = [
    counts.pending > 0 ? `${counts.pending} pending` : "",
    counts.failed > 0 ? `${counts.failed} failed` : "",
    counts.ok > 0 ? `${counts.ok} ok` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    value: String(total),
    detail,
    dot: worstDot([counts.failed > 0 ? "bad" : "ok", counts.pending > 0 ? "warn" : "ok"]),
  };
}

/* ---------- attention list ------------------------------------------------- */

export interface AttentionItem {
  severity: "bad" | "warn" | "info";
  title: string;
  sub: string;
  href: string;
  goLabel: string;
}

/** The severity-to-icon mapping the design's attention rows use. */
export const ATTENTION_ICON = { bad: "alert", warn: "alert", info: "info" } as const;

export function attentionItems(
  rows: FleetRow[],
  domains: CertDomainOut[],
  dnsCredentials: DnsCredentialOut[],
  now = Date.now(),
): AttentionItem[] {
  const items: AttentionItem[] = [];

  for (const row of rows) {
    if (row.state === "error") {
      items.push({
        severity: "bad",
        title: `${row.node.label} is unhealthy`,
        sub: `health ${row.sync?.health ?? "unknown"}${row.sync?.last_seen ? ` · seen ${relativeTime(row.sync.last_seen, now)}` : ""}`,
        href: `/nodes/${row.node.id}/overview`,
        goLabel: "Inspect",
      });
    } else if (row.state === "drifted") {
      items.push({
        severity: "warn",
        title: `${row.node.label} has drifted`,
        sub: "desired hash differs from applied · the node applies on its next pull",
        href: `/nodes/${row.node.id}/overview`,
        goLabel: "Inspect",
      });
    }
    for (const warning of row.sync?.warnings ?? []) {
      items.push({
        severity: "info",
        title: `${row.node.label} reports a warning`,
        sub: warning,
        href: `/nodes/${row.node.id}/overview`,
        goLabel: "View",
      });
    }
  }

  for (const domain of domains) {
    if (!domain.production_certificate) continue;
    const days = daysUntilIso(domain.production_certificate.not_after, new Date(now));
    if (days === null || days > 14) continue;
    items.push({
      severity: "warn",
      title:
        days <= 0
          ? `${domain.name}'s certificate has expired`
          : `${domain.name} renews inside ${days} day${days === 1 ? "" : "s"}`,
      sub: "production current · renews from the daily cron",
      href: `/certificates/domains?d=${domain.id}`,
      goLabel: "Open",
    });
  }

  if (dnsCredentials.length > 0 && !dnsCredentials.some((cred) => cred.active)) {
    items.push({
      severity: "warn",
      title: `Inactive DNS credential "${dnsCredentials[0].label}"`,
      sub: "activate it to use it for issuance",
      href: "/certificates/dns",
      goLabel: "Fix",
    });
  }

  return items;
}

/* ---------- plane facts ---------------------------------------------------- */

export interface PlaneFacts {
  keysDetail: string;
  dnsActive: boolean;
  linkTemplate: string;
}

export function planeFacts(
  keys: AdminKeyOut[],
  dnsCredentials: DnsCredentialOut[],
  naming: NamingOut | null,
): PlaneFacts {
  const active = keys.filter((key) => key.disabled_at === null).length;
  const disabled = keys.length - active;
  const parts = [
    active > 0 ? `${active} active` : "",
    disabled > 0 ? `${disabled} disabled` : "",
  ].filter(Boolean);
  return {
    keysDetail: parts.join(" · ") || "no keys yet",
    dnsActive: dnsCredentials.some((cred) => cred.active),
    linkTemplate:
      naming?.templates.link_name_template || naming?.defaults.link_name_template || "",
  };
}

/** Convenience join so the page keeps one fan-out shape. */
export function overviewRows(
  nodes: NodeOut[],
  syncByNode: Record<string, NodeSyncOut | null>,
): FleetRow[] {
  return fleetRows(nodes, syncByNode);
}
