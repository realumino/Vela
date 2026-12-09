import { describe, expect, it } from "vitest";

import {
  actionStats,
  attentionItems,
  certStats,
  nodeStats,
  overviewRows,
  planeFacts,
  userStats,
} from "./overview";
import type {
  AdminKeyOut,
  CertDomainOut,
  DnsCredentialOut,
  NamingOut,
  NodeOut,
  NodeSyncOut,
  UserOut,
} from "../types";

const NOW = new Date("2026-12-08T12:00:00Z");

function node(id: string, label: string): NodeOut {
  return {
    id,
    label,
    address: `${id}.example.com`,
    cert_environment: "production",
    created_at: 1764000000,
    has_config: true,
  };
}

function sync(overrides: Partial<NodeSyncOut> & { node_id: string }): NodeSyncOut {
  return {
    state: "active",
    desired_hash: "aaaa1111",
    applied_hash: "aaaa1111",
    in_sync: true,
    last_seen: 1765000000,
    health: "ok",
    agent_version: "0.9.2",
    xray_version: "26.10.21",
    geodata_version: "202612040626",
    last_error: null,
    warnings: [],
    actions: [],
    nginx_ok: 1,
    nginx_error: null,
    cert_synced_at: 1765000000,
    certs: [],
    ...overrides,
  };
}

function domain(
  id: string,
  name: string,
  prodNotAfter: string | null,
): CertDomainOut {
  return {
    id,
    name,
    path: "default",
    zone_id: "z1",
    include_wildcard: false,
    acme_profile: "tlsserver",
    renew_before_days: null,
    status: "active",
    last_error: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    production_certificate: prodNotAfter
      ? {
          id: "c1",
          environment: "production",
          serial: "aa",
          fingerprint_sha256: "ff",
          sans: [name],
          not_before: "2026-12-01T00:00:00Z",
          not_after: prodNotAfter,
          profile: "tlsserver",
          purged_at: null,
          created_at: "2026-12-01T00:00:00Z",
        }
      : null,
    staging_certificate: null,
  };
}

describe("nodeStats", () => {
  it("summarizes sync states and marks unhealthy as bad", () => {
    const rows = overviewRows(
      [node("a", "A"), node("b", "B"), node("c", "C")],
      {
        a: sync({ node_id: "a" }),
        b: sync({ node_id: "b", in_sync: false, applied_hash: "bbbb2222", last_error: "boom" }),
        c: sync({ node_id: "c", in_sync: false, applied_hash: "cccc3333" }),
      },
    );
    const card = nodeStats(rows);
    expect(card.value).toBe("3");
    expect(card.detail).toBe("1 in sync · 1 drifted · 1 unhealthy");
    expect(card.dot).toBe("bad");
  });

  it("degrades gracefully with no nodes", () => {
    expect(nodeStats([])).toEqual({ value: "0", detail: "no nodes yet", dot: "idle" });
  });
});

describe("userStats", () => {
  const users: UserOut[] = [
    { username: "a", status: "active", expire: null, note: null, sub_token: null, sub_token_created_at: null, created_at: 0, access: {} },
    {
      username: "b",
      status: "active",
      expire: Math.floor(NOW.getTime() / 1000) - 100,
      note: null,
      sub_token: null,
      sub_token_created_at: null,
      created_at: 0,
      access: {},
    },
    { username: "c", status: "disabled", expire: null, note: null, sub_token: null, sub_token_created_at: null, created_at: 0, access: {} },
  ] as UserOut[];

  it("breaks down active/expired/disabled", () => {
    const card = userStats(users, NOW.getTime());
    expect(card.value).toBe("3");
    expect(card.detail).toBe("1 active · 1 expired · 1 disabled");
  });
});

describe("certStats", () => {
  it("counts domains and reports the nearest production expiry", () => {
    const card = certStats(
      [domain("d1", "a.example.com", "2026-12-13T00:00:00Z"), domain("d2", "b.example.com", "2027-01-30T00:00:00Z")],
      NOW,
    );
    expect(card.value).toBe("2");
    expect(card.detail).toBe("next expiry in 4 days");
    expect(card.dot).toBe("warn");
  });

  it("stays calm beyond two weeks", () => {
    const card = certStats([domain("d1", "a.example.com", "2027-01-30T00:00:00Z")], NOW);
    expect(card.dot).toBe("ok");
  });
});

describe("actionStats", () => {
  it("counts actions by state across nodes", () => {
    const card = actionStats([
      sync({ node_id: "a", actions: [
        { action: "update_geodata", state: "pending", target: null, message: null, requested_at: 0, finished_at: null },
        { action: "update_geodata", state: "ok", target: null, message: null, requested_at: 0, finished_at: 1 },
      ] }),
      sync({ node_id: "b", actions: [
        { action: "update_geodata", state: "failed", target: null, message: null, requested_at: 0, finished_at: 1 },
      ] }),
    ]);
    expect(card.value).toBe("3");
    expect(card.detail).toBe("1 pending · 1 failed · 1 ok");
    expect(card.dot).toBe("bad");
  });
});

describe("attentionItems", () => {
  it("surfaces unhealthy, drifted, warnings, expiring certs and inactive DNS", () => {
    const rows = overviewRows([node("a", "A"), node("b", "B")], {
      a: sync({ node_id: "a", in_sync: false, applied_hash: "x", last_error: "boom", health: "error:applied", last_seen: 1764900000 }),
      b: sync({ node_id: "b", warnings: ["xray below 26.10.21"] }),
    });
    const items = attentionItems(
      rows,
      [domain("d1", "edge.example.com", "2026-12-14T00:00:00Z")],
      [{ id: "dc1", label: "ops-2025", active: false, created_at: 0, updated_at: 0 }],
      NOW.getTime(),
    );
    expect(items.map((i) => i.severity)).toEqual(["bad", "info", "warn", "warn"]);
    expect(items[0]).toMatchObject({ title: "A is unhealthy", goLabel: "Inspect", href: "/nodes/a/overview" });
    expect(items[1]).toMatchObject({ severity: "info", sub: "xray below 26.10.21" });
    expect(items[2]).toMatchObject({
      title: "edge.example.com renews inside 5 days",
      href: "/certificates/domains?d=d1",
      goLabel: "Open",
    });
    expect(items[3]).toMatchObject({ title: "No enabled DNS credential", goLabel: "Fix" });
  });

  it("returns nothing when the fleet is quiet", () => {
    const rows = overviewRows([node("a", "A")], { a: sync({ node_id: "a" }) });
    expect(attentionItems(rows, [], [])).toEqual([]);
  });
});

describe("planeFacts", () => {
  const keys: AdminKeyOut[] = [
    { id: "k1", label: "a", created_at: 0, disabled_at: null },
    { id: "k2", label: "b", created_at: 0, disabled_at: null },
    { id: "k3", label: "c", created_at: 0, disabled_at: 1 },
  ];
  const naming: NamingOut = {
    templates: { link_name_template: "", subscription_title_template: "" },
    defaults: { link_name_template: "{node} · {subject} → {outbound}", subscription_title_template: "" },
    fields: { link_name: [], subscription_title: [] },
    nodes: [],
  };

  it("summarizes keys, dns and the effective link template", () => {
    const facts = planeFacts(
      keys,
      [{ id: "dc1", label: "x", active: true, created_at: 0, updated_at: 0 }],
      naming,
    );
    expect(facts.keysDetail).toBe("2 active · 1 disabled");
    expect(facts.dnsActive).toBe(true);
    expect(facts.linkTemplate).toBe("{node} · {subject} → {outbound}");
  });

  it("flags the absence of an enabled DNS credential", () => {
    const facts = planeFacts([], [{ id: "dc1", label: "x", active: false, created_at: 0, updated_at: 0 }], null);
    expect(facts.keysDetail).toBe("no keys yet");
    expect(facts.dnsActive).toBe(false);
  });
});
