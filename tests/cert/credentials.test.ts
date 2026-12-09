/**
 * The DNS credential reader, over a real plane.
 *
 * WHY this tier: the lookup (every enabled sealed row, the credential that
 * can read a zone, or a named error) is the contract every DNS call site
 * rides on, and the corrupt-ciphertext row must not hide its neighbours.
 * Zone verification runs against a scripted fetch or the outbound mock; no
 * ACME call and no real Cloudflare request is involved.
 */

import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it } from "vitest";

import {
  activeDnsCredentials,
  dnsCredentialForDomain,
  dnsCredentialForZone,
  NO_DNS_CREDENTIAL_ERROR,
  saveDnsCredential,
  verifyDnsToken,
  type ActiveDnsCredential,
} from "../../src/cert/credentials";
import { createScriptedFetch, jsonResponse } from "./support/fake-fetch";

const savedIds: string[] = [];

async function store(label: string, token: string, at: number): Promise<string> {
  const saved = await saveDnsCredential(env, { label, token }, at);
  savedIds.push(saved.id);
  return saved.id;
}

async function enable(id: string): Promise<void> {
  await env.DB.prepare("UPDATE dns_credentials SET active = 1 WHERE id = ?")
    .bind(id)
    .run();
}

function tokens(credentials: ActiveDnsCredential[]): Array<string | null> {
  return credentials.map((entry) => entry.token);
}

afterEach(async () => {
  for (const id of savedIds.splice(0)) {
    await env.DB.prepare("DELETE FROM dns_credentials WHERE id = ?").bind(id).run();
  }
});

describe("activeDnsCredentials", () => {
  it("names the absence when no row is enabled", async () => {
    await expect(activeDnsCredentials(env)).rejects.toThrow(NO_DNS_CREDENTIAL_ERROR);
  });

  it("returns every enabled row, newest state change first", async () => {
    const older = await store(`older-${crypto.randomUUID()}`, "older-token", 1700);
    const newer = await store(`newer-${crypto.randomUUID()}`, "newer-token", 1800);
    await enable(older);
    await enable(newer);

    const credentials = await activeDnsCredentials(env);
    expect(credentials.map((entry) => entry.id)).toEqual([newer, older]);
    expect(tokens(credentials)).toEqual(["newer-token", "older-token"]);
  });

  it("reports a corrupt row without hiding the others", async () => {
    const good = await store(`good-${crypto.randomUUID()}`, "good-token", 1700);
    const corrupt = await store(`corrupt-${crypto.randomUUID()}`, "corrupt-token", 1800);
    await enable(good);
    await enable(corrupt);
    await env.DB.prepare("UPDATE dns_credentials SET sealed_token = 'not-sealed' WHERE id = ?")
      .bind(corrupt)
      .run();

    const credentials = await activeDnsCredentials(env);
    const broken = credentials.find((entry) => entry.id === corrupt)!;
    expect(broken.token).toBeNull();
    expect(broken.error).toMatch(/DNS token is not a v1 ciphertext/);
    expect(credentials.find((entry) => entry.id === good)?.token).toBe("good-token");
  });
});

describe("dnsCredentialForZone", () => {
  it("falls through an access denial to the credential that can read the zone", async () => {
    const denied = await store(`denied-${crypto.randomUUID()}`, "denied-token", 1800);
    const allowed = await store(`allowed-${crypto.randomUUID()}`, "allowed-token", 1700);
    await enable(denied);
    await enable(allowed);

    const mock = createScriptedFetch(({ request, url }) => {
      expect(url.pathname).toBe("/client/v4/zones/zone-target");
      const authorization = request.headers.get("authorization");
      if (authorization === "Bearer denied-token") {
        return jsonResponse({ success: false, errors: [{ message: "Authentication error" }] }, {
          status: 403,
        });
      }
      expect(authorization).toBe("Bearer allowed-token");
      return jsonResponse({
        success: true,
        result: { id: "zone-target", name: "example.com", status: "active" },
      });
    });

    const resolved = await dnsCredentialForZone(env, "zone-target", { fetch: mock.fetch });
    expect(resolved.id).toBe(allowed);
    expect(resolved.token).toBe("allowed-token");
    expect(resolved.zone.name).toBe("example.com");
    expect(mock.requests).toHaveLength(2);
  });

  it("names every failure when no enabled credential can read the zone", async () => {
    await enable(await store(`nope-a-${crypto.randomUUID()}`, "nope-a", 1800));
    await enable(await store(`nope-b-${crypto.randomUUID()}`, "nope-b", 1700));

    const mock = createScriptedFetch(() =>
      jsonResponse({ success: false, errors: [{ message: "not found" }] }, { status: 404 }),
    );

    await expect(
      dnsCredentialForZone(env, "zone-missing", { fetch: mock.fetch }),
    ).rejects.toThrow(/no enabled DNS credential can access zone zone-missing/);
    expect(mock.requests).toHaveLength(2);
  });

  it("aborts on an upstream fault instead of retrying every credential", async () => {
    await enable(await store(`busy-${crypto.randomUUID()}`, "busy-token", 1800));

    const mock = createScriptedFetch(() =>
      jsonResponse({ success: false, errors: [{ message: "rate limited" }] }, { status: 429 }),
    );

    await expect(
      dnsCredentialForZone(env, "zone-test", { fetch: mock.fetch }),
    ).rejects.toThrow(/rate limited/);
    expect(mock.requests).toHaveLength(1);
  });
});

describe("dnsCredentialForDomain", () => {
  it("uses the credential whose zone list knows the name", async () => {
    const first = await store(`domain-a-${crypto.randomUUID()}`, "domain-a", 1800);
    const second = await store(`domain-b-${crypto.randomUUID()}`, "domain-b", 1700);
    await enable(first);
    await enable(second);

    const mock = createScriptedFetch(({ request, url }) => {
      expect(url.pathname).toBe("/client/v4/zones");
      const authorization = request.headers.get("authorization");
      if (authorization === "Bearer domain-a") {
        return jsonResponse({ success: true, result: [] });
      }
      return jsonResponse({
        success: true,
        result: [{ id: "zone-second", name: "example.com", status: "active" }],
      });
    });

    await expect(
      dnsCredentialForDomain(env, "node1.example.com", { fetch: mock.fetch }),
    ).resolves.toMatchObject({
      zoneId: "zone-second",
      credentialId: second,
      credentialLabel: expect.stringContaining("domain-b"),
    });
  });
});

describe("verifyDnsToken", () => {
  it("counts the zones the pasted token can read", async () => {
    // The outbound mock serves two zones for any token.
    await expect(verifyDnsToken("any-token")).resolves.toBe(2);
  });
});

describe("saveDnsCredential", () => {
  it("stores the token sealed, never in plaintext", async () => {
    const saved = await saveDnsCredential(
      env,
      { label: `sealed-${crypto.randomUUID()}`, token: "surface-secret-token" },
      1700,
    );
    savedIds.push(saved.id);
    const row = await env.DB.prepare(
      "SELECT sealed_token FROM dns_credentials WHERE id = ?",
    )
      .bind(saved.id)
      .first<{ sealed_token: string }>();
    expect(row?.sealed_token.startsWith("v1:")).toBe(true);
    expect(row?.sealed_token).not.toContain("surface-secret-token");
  });
});
