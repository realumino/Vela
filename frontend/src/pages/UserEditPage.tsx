/**
 * The user detail page: access editing, subscription, profile, and the
 * share links the client imports. It also serves creation at /users/new.
 *
 * WHY the sections are built from the node list: the admin never types or
 * even sees a qualified name here. Each section is headed by the node's
 * stored label and contains only that node's registered endpoints, which is
 * what keeps the payload stable when an operator renames a config tag.
 *
 * WHY the access map is authoritative: a node left unchecked is omitted
 * from the payload, and the server deletes that access row. The pure rules
 * live in lib/access.ts and are unit-tested; this page is the plumbing.
 *
 * WHY profile and access save separately: the PUT replaces the user
 * wholesale, so each save assembles its own part from the last saved
 * snapshot and never persists the other card's pending edits.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";

import {
  createUser,
  deleteUser,
  getNodeInbounds,
  getNodeOutbounds,
  getUser,
  getUserLinks,
  listNodes,
  rotateSubToken,
  updateUser,
} from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Menu from "../components/Menu";
import SubscriptionCard from "../components/SubscriptionCard";
import { toast } from "../lib/toast";
import { userState } from "../lib/overview";
import { subscriptionUrl } from "../lib/subscription";
import type {
  AccessForm,
  EndpointsByNode,
  NodeAccessSection,
  NodeEndpoints,
} from "../lib/access";
import {
  emptyAccessForm,
  formFromUser,
  optionsFor,
  toAccessPayload,
  toggleNode,
  toggleOption,
} from "../lib/access";
import { fromLocalInput, toLocalInput } from "../lib/format";
import { usePageTitle } from "../lib/usePageTitle";
import type { NodeOut, ShareLink, UserOut } from "../types";

interface GlobalFields {
  status: string;
  hasExpire: boolean;
  expireLocal: string;
  note: string;
}

const BLANK_GLOBAL: GlobalFields = {
  status: "active",
  hasExpire: false,
  expireLocal: "",
  note: "",
};

const NO_ENDPOINTS: NodeEndpoints = { inbounds: [], outbounds: [] };

export default function UserEditPage() {
  const { username } = useParams();
  const isEdit = Boolean(username);
  const navigate = useNavigate();
  const [nodes, setNodes] = useState<NodeOut[] | null>(null);
  const [endpoints, setEndpoints] = useState<EndpointsByNode>({});
  const [form, setForm] = useState<AccessForm>({});
  const [savedForm, setSavedForm] = useState<AccessForm>({});
  const [global, setGlobal] = useState<GlobalFields>(BLANK_GLOBAL);
  const [user, setUser] = useState<UserOut | null>(null);
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [linkWarnings, setLinkWarnings] = useState<string[]>([]);
  const [usernameInput, setUsernameInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [pending, setPending] = useState<{ kind: "rotate" | "disable" | "delete" } | null>(null);

  usePageTitle(isEdit ? username! : "New user");

  const loadLinks = async (name: string) => {
    const result = await getUserLinks(name);
    setLinks(result.data?.links ?? []);
    setLinkWarnings(result.data?.warnings ?? []);
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const nodeResult = await listNodes();
      if (cancelled) {
        return;
      }
      if (nodeResult.error) {
        setError(nodeResult.error);
        return;
      }
      const list = nodeResult.data ?? [];
      const nodeEndpoints = await loadEndpoints(list);
      if (cancelled) {
        return;
      }
      setEndpoints(nodeEndpoints);
      if (isEdit) {
        const userResult = await getUser(username!);
        if (cancelled) {
          return;
        }
        if (userResult.error || !userResult.data) {
          setError(userResult.error ?? "user not found");
          return;
        }
        const built = formFromUser(userResult.data, list, nodeEndpoints);
        setForm(built);
        setSavedForm(built);
        setGlobal(globalFromUser(userResult.data));
        setUser(userResult.data);
        void loadLinks(username!);
      } else {
        setForm(emptyAccessForm(list));
        setSavedForm(emptyAccessForm(list));
      }
      setNodes(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [username, isEdit]);

  const accessDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(savedForm),
    [form, savedForm],
  );

  /** The PUT replaces the user; each save pairs its own part with the saved rest. */
  const buildBody = (accessForm: AccessForm, globalFields: GlobalFields) => ({
    status: globalFields.status,
    expire: globalFields.hasExpire ? fromLocalInput(globalFields.expireLocal) : null,
    note: globalFields.note || null,
    access: toAccessPayload(accessForm),
  });

  const saveAccess = async () => {
    if (!isEdit || !global) return;
    setBusy(true);
    setError(null);
    const result = await updateUser(username!, buildBody(form, global));
    setBusy(false);
    if (result.error) {
      toast("bad", "Access not saved", result.error);
      return;
    }
    toast("ok", "Access saved", "Applied on the next heartbeat");
    setSavedForm(form);
    void reloadUser();
  };

  const saveProfile = async () => {
    if (!isEdit) return;
    setBusy(true);
    setError(null);
    const result = await updateUser(username!, buildBody(savedForm, global));
    setBusy(false);
    if (result.error) {
      toast("bad", "Profile not saved", result.error);
      return;
    }
    toast("ok", "Profile saved");
    void reloadUser();
  };

  const reloadUser = async () => {
    if (!isEdit) return;
    const [userResult] = await Promise.all([getUser(username!)]);
    if (userResult.data) {
      setUser(userResult.data);
      setGlobal(globalFromUser(userResult.data));
    }
  };

  const submitCreate = async () => {
    const name = usernameInput.trim();
    if (!/^[^@\s]{1,32}$/.test(name)) {
      setError("Use up to 32 characters, without @ or spaces.");
      return;
    }
    if (global.hasExpire && !global.expireLocal) {
      setError("Pick an expiry date or clear it.");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await createUser({ username: name, ...buildBody(savedForm, global) });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    toast("ok", "User created", "Grant access, then generate a subscription URL");
    navigate(`/users/${encodeURIComponent(name)}`);
  };

  const rotate = async () => {
    if (!user) return;
    const result = await rotateSubToken(user.username);
    if (result.error || !result.data) {
      toast("bad", "Subscription not rotated", result.error ?? undefined);
      return;
    }
    toast("ok", user.sub_token ? "Subscription rotated" : "Subscription generated", "Import the new URL into clients");
    await reloadUser();
    void loadLinks(user.username);
  };

  const setStatus = async (status: "active" | "disabled") => {
    if (!user) return;
    const result = await updateUser(user.username, buildBody(savedForm, { ...global, status }));
    if (result.error) {
      toast("bad", status === "disabled" ? "User not disabled" : "User not enabled", result.error);
      return;
    }
    toast("ok", status === "disabled" ? "User disabled" : "User enabled", "Applied on the next heartbeat");
    await reloadUser();
  };

  const remove = async () => {
    if (!user) return;
    const result = await deleteUser(user.username);
    if (result.error) {
      toast("bad", "User not deleted", result.error);
      return;
    }
    toast("ok", "User deleted");
    navigate("/users");
  };

  if (nodes === null) {
    return (
      <div className="view">
        <div className="skel skel-line" style={{ width: "30%" }} />
        <div className="skel skel-line mt-12" style={{ width: "50%" }} />
      </div>
    );
  }

  const state = user ? userState(user) : null;
  const expireDate = global.hasExpire && global.expireLocal ? global.expireLocal.slice(0, 10) : "";
  const url = subscriptionUrl(window.location.origin, user?.sub_token ?? null);
  const linksByNode = groupLinksByNode(links ?? [], nodes);

  return (
    <div className="view">
      <div className="crumb">
        <Link to="/users">Users</Link>
        <Icon name="chev-r" />
        <span className="here mono">{isEdit ? username : "new user"}</span>
      </div>
      <div className="page-head">
        <div className="grow">
          <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <h1 className="page-title mono" style={{ letterSpacing: "-0.01em" }}>
              {isEdit ? username : "New user"}
            </h1>
            {state === "active" && (
              <span className="pill pill-ok">
                <span className="dot" />
                active
              </span>
            )}
            {state === "disabled" && <span className="pill pill-plain">disabled</span>}
            {state === "expired" && (
              <span className="pill pill-warn">
                <span className="dot" />
                expired
              </span>
            )}
          </div>
          {isEdit && user && (
            <div className="node-idline">
              <span>created {new Date(user.created_at * 1000).toISOString().slice(0, 10)}</span>
              <span className="sep">·</span>
              <span>{user.expire ? `expires ${new Date(user.expire * 1000).toISOString().slice(0, 10)}` : "no expiry"}</span>
              <span className="sep">·</span>
              <span>{accessBrief(user)}</span>
            </div>
          )}
        </div>
        <div className="actions">
          {isEdit && url && (
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(url).then(
                  () => toast("ok", "Subscription URL copied"),
                  () => toast("bad", "Copy failed"),
                );
              }}
            >
              <Icon name="copy" />
              Copy subscription URL
            </button>
          )}
          {!isEdit && (
            <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void submitCreate()}>
              {busy ? "Creating…" : "Create user"}
            </button>
          )}
          {isEdit && (
            <button
              type="button"
              className="btn-icon"
              aria-label="User actions"
              aria-haspopup="true"
              onClick={(event) => setMenuAnchor(event.currentTarget)}
            >
              <Icon name="dots" />
            </button>
          )}
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="split c-2-1" style={{ marginBottom: 16 }}>
        <div className="card">
          <div className="card-head">
            <span className="title">Access by node</span>
          </div>
          <div>
            {nodes.length === 0 ? (
              <div className="card-body">
                <p className="small-2 muted">No nodes exist yet — create one first.</p>
              </div>
            ) : (
              nodes.map((node, index) => (
                <div key={node.id} style={{ padding: "14px 18px 16px" }} {...(index > 0 ? { "data-sect-rule": "" } : {})}>
                  <AccessSection
                    node={node}
                    section={form[node.id]}
                    endpoints={endpoints[node.id] ?? NO_ENDPOINTS}
                    onToggleNode={() => setForm((current) => toggleNode(current, node.id))}
                    onToggleOption={(list, id) =>
                      setForm((current) => {
                        // First selection on a node grants it; the pure
                        // helpers stay authoritative (lib/access).
                        if (!current[node.id]?.authorized) {
                          let next = toggleNode(current, node.id);
                          next = toggleOption(next, node.id, list, id);
                          return next;
                        }
                        return toggleOption(current, node.id, list, id);
                      })
                    }
                  />
                </div>
              ))
            )}
          </div>
          {isEdit && (
            <div className="card-foot row">
              <span className="spacer" />
              <button className="btn btn-ghost btn-sm" type="button" hidden={!accessDirty} onClick={() => setForm(savedForm)}>
                Discard
              </button>
              <button className="btn btn-primary btn-sm" type="button" disabled={!accessDirty || busy} onClick={() => void saveAccess()}>
                Save access
              </button>
            </div>
          )}
        </div>

        <div className="stack">
          {isEdit ? (
            <SubscriptionCard username={username!} />
          ) : (
            <div className="card">
              <div className="card-head">
                <span className="title">Subscription</span>
              </div>
              <div className="card-body" style={{ paddingTop: 12 }}>
                <p className="small-2 muted">A subscription URL is minted after the user exists; generate it on the user page.</p>
              </div>
            </div>
          )}

          <div className="card">
            <div className="card-head">
              <span className="title">Profile</span>
            </div>
            <div className="card-body form-grid" style={{ paddingTop: 14 }}>
              {!isEdit && (
                <Field label="Username" htmlFor="up-name" error={error ?? undefined}>
                  <input
                    id="up-name"
                    className={`input mono${error ? " is-invalid" : ""}`}
                    value={usernameInput}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(event) => setUsernameInput(event.target.value)}
                  />
                  <span className="help">Up to 32 characters, without <span className="mono">@</span> or spaces.</span>
                </Field>
              )}
              <Field label="Status">
                <div className="seg" role="group" aria-label="User status">
                  <button
                    type="button"
                    aria-pressed={global.status === "active"}
                    onClick={() => setGlobal({ ...global, status: "active" })}
                  >
                    Active
                  </button>
                  <button
                    type="button"
                    aria-pressed={global.status === "disabled"}
                    onClick={() => setGlobal({ ...global, status: "disabled" })}
                  >
                    Disabled
                  </button>
                </div>
                <span className="help">Disabled: removed from the running config. Expired: the subscription returns empty.</span>
              </Field>
              <Field label="Expires" htmlFor="up-expire">
                <input
                  id="up-expire"
                  className="input"
                  type="date"
                  value={expireDate}
                  onChange={(event) => {
                    const value = event.target.value;
                    setGlobal({ ...global, hasExpire: value !== "", expireLocal: value ? `${value}T00:00` : "" });
                  }}
                />
                <span className="help">An expired user receives an empty subscription.</span>
              </Field>
              <Field label="Note" htmlFor="up-note">
                <textarea
                  id="up-note"
                  className="textarea"
                  rows={2}
                  placeholder="Who is this, and why"
                  value={global.note}
                  onChange={(event) => setGlobal({ ...global, note: event.target.value })}
                />
              </Field>
              {isEdit && (
                <div className="row">
                  <span className="spacer" />
                  <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void saveProfile()}>
                    Save profile
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {isEdit && (
        <div className="card">
          <div className="card-head">
            <span className="title">Share links</span>
            <span className="sub">links the client imports, across all nodes</span>
            <div className="end">
              <Link className="link-ink small-2" to="/naming">
                Open naming
              </Link>
            </div>
          </div>
          {linkWarnings.length > 0 && (
            <div style={{ padding: "12px 18px 0" }}>
              <div className="note note-warn">
                <Icon name="alert" />
                <div className="body" style={{ fontSize: 12.5 }}>
                  {linkWarnings.map((warning) => (
                    <div key={warning}>{warning}</div>
                  ))}
                </div>
              </div>
            </div>
          )}
          <div>
            {linksByNode.length === 0 ? (
              <EmptyState
                icon="link"
                title="No links to share"
                body="Links appear once the user has access to a node with a config and a domain."
              />
            ) : (
              linksByNode.map((group, index) => (
                <div key={group.label} style={{ padding: "14px 18px 4px" }} {...(index > 0 ? { "data-sect-rule": "" } : {})}>
                  <div className="row" style={{ marginBottom: 6 }}>
                    <span className="small" style={{ fontWeight: 600 }}>
                      {group.label}
                    </span>
                    <span className="cell-sub" style={{ marginTop: 0 }}>
                      {group.address}
                    </span>
                  </div>
                  {group.links.map((link) => (
                    <div className="sharelink" key={link.uri} style={{ padding: "9px 0" }}>
                      <div className="row" style={{ gap: 8 }}>
                        <span className="small" style={{ fontWeight: 500 }}>
                          {link.label ?? `${link.inbound} → ${link.outbound}`}
                        </span>
                        {link.profile && (
                          <span className="pill pill-plain mono" style={{ fontSize: 12 }}>
                            {link.profile}
                          </span>
                        )}
                        <span className="spacer" />
                        <span className="cell-sub trunc" style={{ maxWidth: 280, marginTop: 0 }}>
                          {`${link.inbound} → ${link.outbound}`}
                        </span>
                        <button
                          type="button"
                          className="copybtn"
                          aria-label="Copy link URI"
                          onClick={() => {
                            void navigator.clipboard.writeText(link.uri).then(
                              () => toast("ok", "Link URI copied"),
                              () => toast("bad", "Copy failed"),
                            );
                          }}
                        >
                          <Icon name="copy" />
                        </button>
                      </div>
                      <div className="cell-sub trunc mt-4" style={{ maxWidth: 640 }}>
                        {link.uri}
                      </div>
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {menuAnchor && user && (
        <Menu
          anchor={menuAnchor}
          onClose={() => setMenuAnchor(null)}
          items={[
            { icon: "rotate", label: user.sub_token ? "Rotate subscription…" : "Generate subscription…", onSelect: () => setPending({ kind: "rotate" }) },
            "sep",
            {
              icon: "user",
              label: user.status === "disabled" ? "Enable user" : "Disable user…",
              onSelect: () =>
                user.status === "disabled"
                  ? void setStatus("active")
                  : setPending({ kind: "disable" }),
            },
            { icon: "trash", label: "Delete user…", danger: true, onSelect: () => setPending({ kind: "delete" }) },
          ]}
        />
      )}
      {pending?.kind === "rotate" && (
        <ConfirmDialog
          title={user?.sub_token ? "Rotate subscription URL?" : "Generate subscription URL?"}
          body="The old URL stops working immediately. Clients using it must import the new URL."
          confirmLabel={user?.sub_token ? "Rotate now" : "Generate"}
          danger={!!user?.sub_token}
          onClose={() => setPending(null)}
          onConfirm={() => {
            setPending(null);
            void rotate();
          }}
        />
      )}
      {pending?.kind === "disable" && (
        <ConfirmDialog
          title={`Disable ${username}?`}
          body="The user is removed from the running config on every node. The row, access and subscription URL are kept."
          confirmLabel="Disable user"
          danger
          onClose={() => setPending(null)}
          onConfirm={() => {
            setPending(null);
            void setStatus("disabled");
          }}
        />
      )}
      {pending?.kind === "delete" && (
        <ConfirmDialog
          title={`Delete ${username}?`}
          body="Removes the user, their access entries and their subscription URL. Clients with that URL receive an empty subscription."
          confirmLabel="Delete user"
          danger
          onClose={() => setPending(null)}
          onConfirm={() => {
            setPending(null);
            void remove();
          }}
        />
      )}
    </div>
  );
}

function accessBrief(user: UserOut): string {
  const entries = Object.values(user.access);
  if (entries.length === 0) return "no access";
  const inboundCount = entries.reduce((sum, access) => sum + access.allowed_inbounds.length, 0);
  const outboundCount = entries.reduce((sum, access) => sum + access.allowed_outbounds.length, 0);
  return `${entries.length} node${entries.length === 1 ? "" : "s"} · ${inboundCount} in · ${outboundCount} out`;
}

function groupLinksByNode(links: ShareLink[], nodes: NodeOut[]) {
  const groups = new Map<string, { label: string; address: string; links: ShareLink[] }>();
  for (const link of links) {
    const node = nodes.find((candidate) => candidate.id === link.node);
    const label = node?.label ?? link.node;
    const group = groups.get(label) ?? { label, address: node?.address ?? link.node, links: [] };
    group.links.push(link);
    groups.set(label, group);
  }
  return [...groups.values()];
}

/** One node's membership chips and endpoint toggles. */
function AccessSection({
  node,
  section,
  endpoints,
  onToggleNode,
  onToggleOption,
}: {
  node: NodeOut;
  section: NodeAccessSection | undefined;
  endpoints: NodeEndpoints;
  onToggleNode: () => void;
  onToggleOption: (list: "inbound" | "outbound", id: string) => void;
}) {
  const authorized = section?.authorized ?? false;
  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="small" style={{ fontWeight: 600 }}>
          {node.label}
        </span>
        <span className="cell-sub" style={{ marginTop: 0 }}>
          {node.address || node.id}
        </span>
        <span className="spacer" />
        <button
          type="button"
          className={`pill ${authorized ? "pill-ok" : "pill-plain"}`}
          role="switch"
          aria-checked={authorized}
          aria-label={`Grant access on ${node.label}`}
          onClick={onToggleNode}
          style={{ textDecoration: "none", cursor: "pointer" }}
        >
          {authorized ? (
            <>
              <span className="dot" />
              granted
            </>
          ) : (
            "no access yet"
          )}
        </button>
      </div>
      {authorized && section ? (
        <div className="stack-6" style={{ gap: 10 }}>
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>
              Allowed inbounds
            </div>
            <div className="reg">
              {optionsFor("inbound", endpoints, section.allowedInbounds).map((option) => (
                <AccessChip
                  key={option.id}
                  tag={option.label}
                  meta={option.detail}
                  on={section.allowedInbounds.includes(option.id)}
                  onToggle={() => onToggleOption("inbound", option.id)}
                />
              ))}
              {endpoints.inbounds.length === 0 && <span className="small-2 muted">None available — the node has no config, or declares none.</span>}
            </div>
          </div>
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>
              Allowed exits
            </div>
            <div className="reg">
              {optionsFor("outbound", endpoints, section.allowedOutbounds).map((option) => (
                <AccessChip
                  key={option.id}
                  tag={option.label}
                  meta={option.detail}
                  on={section.allowedOutbounds.includes(option.id)}
                  onToggle={() => onToggleOption("outbound", option.id)}
                />
              ))}
              {endpoints.outbounds.length === 0 && <span className="small-2 muted">None available.</span>}
            </div>
          </div>
        </div>
      ) : (
        <p className="small-2 muted">No access on this node.</p>
      )}
    </>
  );
}

function AccessChip({
  tag,
  meta,
  on,
  onToggle,
}: {
  tag: string;
  meta: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button type="button" className={`reg-chip${on ? " is-on" : ""}`} role="switch" aria-checked={on} onClick={onToggle}>
      <Icon name="check" className="ic" />
      <span className="tag">{tag}</span>
      <span className="meta">{meta}</span>
    </button>
  );
}

/**
 * WHAT: fetch each node's registered inbounds and exits.
 *
 * WHY both calls per node: the editor needs labels and the block flag, and
 * a 503 (no config) simply yields empty lists — the section then shows its
 * empty state instead of failing the page.
 */
async function loadEndpoints(nodes: NodeOut[]): Promise<EndpointsByNode> {
  const entries = await Promise.all(
    nodes.map(async (node) => {
      const [inboundResult, outboundResult] = await Promise.all([
        getNodeInbounds(node.id),
        getNodeOutbounds(node.id),
      ]);
      return [
        node.id,
        {
          inbounds: inboundResult.data ?? [],
          outbounds: outboundResult.data ?? [],
        },
      ] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/** Project a stored user onto the form's global fields. */
function globalFromUser(user: {
  status: string;
  expire: number | null;
  note: string | null;
}): GlobalFields {
  const expires = Boolean(user.expire && user.expire > 0);
  return {
    status: user.status,
    hasExpire: expires,
    expireLocal: expires ? toLocalInput(user.expire!) : "",
    note: user.note ?? "",
  };
}
