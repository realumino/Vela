/**
 * The DNS API credentials the certificate subsystem runs on.
 *
 * WHY this module and not a binding read everywhere: credentials are sealed
 * rows the panel verifies, stores and enables, and every call site must agree
 * on how one is chosen. One reader per question keeps that from drifting:
 *
 * - `activeDnsCredentials` lists every enabled credential (unsealed, with a
 *   per-row error when the ciphertext cannot be opened);
 * - `dnsCredentialForZone` picks the first enabled credential that can read a
 *   zone, so several Cloudflare accounts can serve one plane;
 * - `dnsCredentialForDomain` resolves a fresh domain name through the enabled
 *   credentials' zone lists.
 *
 * WHY row-only: there is no env fallback. The panel is the only place a DNS
 * token exists, and a plane with no enabled row fails issuance with
 * `no DNS credential configured` instead of quietly using a deploy-time
 * binding. Rotation and recovery are panel actions.
 */

import { ApiError } from "../models";
import * as db from "../db";
import { unseal, seal } from "../services/key_cipher";
import {
  CloudflareApiError,
  findZoneId,
  getZone,
  listZones,
  type CloudflareZone,
} from "./dns/cloudflare";

export const NO_DNS_CREDENTIAL_ERROR = "no DNS credential configured";

/**
 * WHAT: the env slice the credential reader needs.
 *
 * WHY a Pick and not Env: issuance runs on `IssueEnv` (DB and KEY_SECRET —
 * the sealing key), and the reader must work on that slice unchanged.
 */
export type DnsCredentialEnv = Pick<Env, "DB" | "KEY_SECRET">;

/**
 * HOW a credential is selected: the plane never routes by "the active token".
 * Each operation names the zone it touches, and the first enabled credential
 * that can read that zone serves it. See `dnsCredentialForZone`.
 */

/** WHAT: an enabled row with its token; `token` is null when the sealed
 * ciphertext cannot be opened, and `error` says why. */
export interface ActiveDnsCredential {
  id: string;
  label: string;
  token: string | null;
  error: string | null;
}

/** WHAT: a credential that Cloudflare confirmed can read the requested zone. */
export interface ZoneDnsCredential {
  id: string;
  label: string;
  token: string;
  zone: CloudflareZone;
}

/** WHAT: the zone a fresh domain resolves to, and the credential that found it. */
export interface DomainDnsZone {
  zoneId: string;
  credentialId: string;
  credentialLabel: string;
}

/** WHAT: no enabled credential can act on a zone the operation needs. */
export class DnsZoneAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DnsZoneAccessError";
  }
}

/**
 * WHAT: every enabled credential, newest state change first.
 *
 * WHY one row's unseal failure does not throw: a corrupt row must not take
 * the other credentials out of service; it is listed with `token: null` and
 * the reader's sentence so the panel and the aggregate errors can name it.
 *
 * WHY the named error when none is enabled: that absence is a configuration
 * fact operators already know from `last_error`, not an upstream failure.
 */
export async function activeDnsCredentials(
  env: DnsCredentialEnv,
): Promise<ActiveDnsCredential[]> {
  const rows = await db.listActiveDnsCredentials(env.DB);
  if (rows.length === 0) {
    throw new Error(NO_DNS_CREDENTIAL_ERROR);
  }
  return await Promise.all(
    rows.map(async (row): Promise<ActiveDnsCredential> => {
      try {
        return {
          id: row.id,
          label: row.label,
          token: await unseal(env, "DNS token", row.sealed_token),
          error: null,
        };
      } catch (error) {
        return {
          id: row.id,
          label: row.label,
          token: null,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }),
  );
}

/**
 * WHAT: the credential and zone for a zone id the plane already stores.
 *
 * WHY probe with `GET /zones/{id}`: a zone id is account-scoped, so asking a
 * token to read it is the only honest way to learn whether that credential
 * owns the zone. The probe is one request per attempt, and the enabled order
 * is the dispatch preference.
 *
 * WHY only an access denial falls through: 401/403/404 mean "not this token's
 * zone", but a 429, a 5xx, or a network failure would answer the same way for
 * every credential — retrying the rest would multiply an outage and hide its
 * cause, so those abort immediately.
 */
export async function dnsCredentialForZone(
  env: DnsCredentialEnv,
  zoneId: string,
  options: { fetch?: typeof fetch; requestTimeoutMs?: number } = {},
): Promise<ZoneDnsCredential> {
  const credentials = await activeDnsCredentials(env);
  const failures: string[] = [];
  for (const credential of credentials) {
    if (credential.token === null) {
      failures.push(`${credential.label}: ${credential.error}`);
      continue;
    }
    try {
      const zone = await getZone({ apiToken: credential.token, zoneId, ...options });
      return {
        id: credential.id,
        label: credential.label,
        token: credential.token,
        zone,
      };
    } catch (error) {
      if (!isZoneAccessDenial(error)) throw error;
      failures.push(`${credential.label}: ${error.message}`);
    }
  }
  throw new DnsZoneAccessError(
    `no enabled DNS credential can access zone ${zoneId}` +
      (failures.length > 0 ? ` (${failures.join("; ")})` : ""),
  );
}

/**
 * WHAT: resolve a domain name to its zone through the enabled credentials.
 *
 * WHY per credential and not a union lookup: two credentials may read
 * different account zone lists; the first one that knows the name owns it.
 * The walk itself lives in `findZoneId`, unchanged.
 */
export async function dnsCredentialForDomain(
  env: DnsCredentialEnv,
  domain: string,
  options: { fetch?: typeof fetch; requestTimeoutMs?: number } = {},
): Promise<DomainDnsZone> {
  const credentials = await activeDnsCredentials(env);
  const failures: string[] = [];
  for (const credential of credentials) {
    if (credential.token === null) {
      failures.push(`${credential.label}: ${credential.error}`);
      continue;
    }
    try {
      const zoneId = await findZoneId({
        apiToken: credential.token,
        domain,
        ...options,
      });
      return {
        zoneId,
        credentialId: credential.id,
        credentialLabel: credential.label,
      };
    } catch (error) {
      if (!isZoneAccessDenial(error)) throw error;
      failures.push(`${credential.label}: ${error.message}`);
    }
  }
  throw new DnsZoneAccessError(
    `no enabled DNS credential can access a zone for ${domain}` +
      (failures.length > 0 ? ` (${failures.join("; ")})` : ""),
  );
}

/**
 * WHAT: 401/403/404 are the credential-scoped answers — the token cannot see
 * this endpoint or account. 409 is a real zone state (inactive) and stops the
 * search; 429/5xx/network errors are upstream failures.
 */
function isZoneAccessDenial(error: unknown): error is CloudflareApiError {
  return (
    error instanceof CloudflareApiError &&
    (error.status === 401 || error.status === 403 || error.status === 404)
  );
}

/**
 * WHAT: one stored credential as the API returns it — never the token, in
 * any form. The ciphertext is not returned either: it is not secret the way
 * the plaintext is, but nothing in the panel needs it.
 */
export function credentialOut(row: db.DnsCredentialRow): {
  id: string;
  label: string;
  active: boolean;
  created_at: number;
  updated_at: number;
} {
  return {
    id: row.id,
    label: row.label,
    active: row.active === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/** WHAT: every stored credential projected for the list endpoint. */
export async function listCredentialRows(env: DnsCredentialEnv): Promise<
  Array<ReturnType<typeof credentialOut>>
> {
  return (await db.listDnsCredentials(env.DB)).map(credentialOut);
}

/** WHAT: one row projected after a state change (enable/disable). */
export async function credentialRowOut(
  env: DnsCredentialEnv,
  id: string,
): Promise<ReturnType<typeof credentialOut>> {
  const row = await db.getDnsCredential(env.DB, id);
  if (row === null) {
    throw new ApiError(404, "credential not found");
  }
  return credentialOut(row);
}

/**
 * WHAT: verify a pasted token against `GET /zones` and return the zone
 * count.
 *
 * WHY verify before storing: a typo would otherwise sit in the database as
 * an enabled credential and surface as a Cloudflare 401 mid-issuance, days
 * later. The count is also the panel's confirmation that the token can
 * read the zones issuance needs.
 *
 * WHY the Cloudflare error becomes 422: a rejected paste is bad input, not
 * an upstream outage — the operator fixes it by pasting again.
 */
export async function verifyDnsToken(token: string): Promise<number> {
  try {
    const zones = await listZones({ apiToken: token });
    return zones.length;
  } catch (error) {
    if (error instanceof CloudflareApiError) {
      throw new ApiError(422, `token rejected by Cloudflare: ${error.message}`);
    }
    throw error;
  }
}

/**
 * WHAT: verify, seal, and store one credential; an `id` re-saves that row.
 *
 * WHY re-save instead of insert-only: replacing a credential's token (a
 * rotation) is one action on one row; inserting a second row and enabling it
 * would do the same through three actions and leave the old row behind as
 * clutter.
 */
export async function saveDnsCredential(
  env: DnsCredentialEnv,
  input: { label: string; token: string; id?: string },
  at: number,
): Promise<{ id: string; label: string; active: boolean; zones: number }> {
  const zones = await verifyDnsToken(input.token);
  const sealed = await seal(env, input.token);
  if (input.id !== undefined && input.id !== "") {
    const existing = await db.getDnsCredential(env.DB, input.id);
    if (existing === null) {
      throw new ApiError(404, "credential not found");
    }
    await db.updateDnsCredentialToken(env.DB, existing.id, input.label, sealed, at);
    return { id: existing.id, label: input.label, active: existing.active === 1, zones };
  }
  const id = crypto.randomUUID();
  await db.insertDnsCredential(env.DB, {
    id,
    label: input.label,
    sealed_token: sealed,
    created_at: at,
    updated_at: at,
  });
  return { id, label: input.label, active: false, zones };
}

/**
 * WHAT: enable or disable one credential.
 *
 * WHY the pre-check: the state change must 404 on a missing id, not create
 * phantom state; enabling does not clear the other rows.
 */
export async function setDnsCredentialActive(
  env: DnsCredentialEnv,
  id: string,
  active: boolean,
  at: number,
): Promise<void> {
  const existing = await db.getDnsCredential(env.DB, id);
  if (existing === null) {
    throw new ApiError(404, "credential not found");
  }
  await db.setDnsCredentialActive(env.DB, id, active, at);
}

/**
 * WHAT: delete one credential row.
 *
 * WHY no protection for an enabled row: deleting it must be possible (that
 * is how the operator withdraws a token); issuance for its zones then fails
 * with the named error unless another enabled credential can read them,
 * which is the honest state.
 */
export async function deleteDnsCredential(
  env: DnsCredentialEnv,
  id: string,
): Promise<void> {
  const existing = await db.getDnsCredential(env.DB, id);
  if (existing === null) {
    throw new ApiError(404, "credential not found");
  }
  await db.deleteDnsCredential(env.DB, id);
}
