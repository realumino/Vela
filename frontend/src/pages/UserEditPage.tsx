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
 * Profile and access saves use the corresponding fields of the partial PUT.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";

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
import { SubscriptionCardView } from "../components/SubscriptionCard";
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
import { userEditPath, usernameFromPath } from "../lib/userPath";
import type { NodeOut, ShareLink, UserOut, UserUpdateIn } from "../types";

interface GlobalFields {
  status: string;
  expireDate: string;
  note: string;
}

const BLANK_GLOBAL: GlobalFields = {
  status: "active",
  expireDate: "",
  note: "",
};

const NO_ENDPOINTS: NodeEndpoints = { inbounds: [], outbounds: [] };

export default function UserEditPage() {
  const params = useParams<"username">();
  const { pathname } = useLocation();
  const username = usernameFromPath(pathname, params.username);
  return <UserEditor key={username ?? ""} username={username} />;
}

function UserEditor({ username }: { username: string | undefined }) {
  const isEdit = username !== undefined;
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
  const [loadError, setLoadError] = useState<{ message: string; missing: boolean } | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const writeInFlight = useRef(false);
  const linksRequest = useRef(0);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [pending, setPending] = useState<{ kind: "rotate" | "disable" | "delete" } | null>(null);

  usePageTitle(username ?? "New user");

  const loadLinks = useCallback(async (name: string) => {
    const request = ++linksRequest.current;
    const result = await getUserLinks(name);
    if (request !== linksRequest.current) return;
    setLinks(result.data?.links ?? []);
    setLinkWarnings(result.data?.warnings ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoadError(null);
      const [nodeResult, userResult] = await Promise.all([
        listNodes(),
        username === undefined ? null : getUser(username),
      ]);
      if (cancelled) return;
      if (userResult && (userResult.error || !userResult.data)) {
        setLoadError({
          message: userResult.error ?? "Could not load user.",
          missing: userResult.status === 404,
        });
        return;
      }
      if (nodeResult.error) {
        setLoadError({ message: nodeResult.error, missing: false });
        return;
      }

      const list = nodeResult.data ?? [];
      const nodeEndpoints = await loadEndpoints(list);
      if (cancelled) return;
      const loadedUser = userResult?.data ?? null;
      const initialForm = loadedUser ? formFromUser(loadedUser, list, nodeEndpoints) : emptyAccessForm(list);
      setEndpoints(nodeEndpoints);
      setForm(initialForm);
      setSavedForm(initialForm);
      setNodes(list);
      if (loadedUser) {
        setGlobal(globalFromUser(loadedUser));
        setUser(loadedUser);
        void loadLinks(loadedUser.username);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [username, loadAttempt, loadLinks]);

  const accessDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(savedForm),
    [form, savedForm],
  );

  const savedProfile = user && globalFromUser(user);
  const profileChanges: UserUpdateIn = {};
  if (savedProfile) {
    if (global.status !== savedProfile.status) profileChanges.status = global.status;
    if (global.note !== savedProfile.note) profileChanges.note = global.note;
    if (global.expireDate !== savedProfile.expireDate) {
      profileChanges.expire = global.expireDate ? fromLocalInput(`${global.expireDate}T00:00`) : 0;
    }
  }
  const profileDirty = Object.keys(profileChanges).length > 0;

  const runWrite = async (write: () => Promise<void>) => {
    if (writeInFlight.current) return;
    writeInFlight.current = true;
    setBusy(true);
    try {
      await write();
    } finally {
      writeInFlight.current = false;
      setBusy(false);
    }
  };

  const applyUser = (updated: UserOut, accepted: GlobalFields) => {
    const profile = globalFromUser(updated);
    setUser(updated);
    setGlobal((current) => ({
      status: current.status === accepted.status ? profile.status : current.status,
      expireDate: current.expireDate === accepted.expireDate ? profile.expireDate : current.expireDate,
      note: current.note === accepted.note ? profile.note : current.note,
    }));
  };

  const saveAccess = () => runWrite(async () => {
    if (!user || !nodes) return;
    const result = await updateUser(user.username, { access: toAccessPayload(form) });
    if (result.error || !result.data) {
      toast("bad", "Access not saved", result.error ?? undefined);
      return;
    }
    const saved = formFromUser(result.data, nodes, endpoints);
    setSavedForm(saved);
    setForm((current) => current === form ? saved : current);
    applyUser(result.data, globalFromUser(user));
    toast("ok", "Access saved", "Applied on the next heartbeat");
    void loadLinks(user.username);
  });

  const saveProfile = () => runWrite(async () => {
    if (!user || !profileDirty) return;
    if (Number.isNaN(profileChanges.expire)) {
      toast("bad", "Profile not saved", "Pick a valid expiry date.");
      return;
    }
    const result = await updateUser(user.username, profileChanges);
    if (result.error || !result.data) {
      toast("bad", "Profile not saved", result.error ?? undefined);
      return;
    }
    applyUser(result.data, global);
    toast("ok", "Profile saved");
  });

  const submitCreate = () => runWrite(async () => {
    const name = usernameInput.trim();
    if (!/^[^@\s]{1,32}$/.test(name)) {
      setError("Use up to 32 characters, without @ or spaces.");
      return;
    }
    const expire = global.expireDate ? fromLocalInput(`${global.expireDate}T00:00`) : null;
    if (Number.isNaN(expire)) {
      setError("Pick a valid expiry date.");
      return;
    }
    setError(null);
    const result = await createUser({
      username: name,
      status: global.status,
      expire,
      note: global.note || null,
      access: toAccessPayload(form),
    });
    if (result.error || !result.data) {
      setError(result.error ?? "Could not create user.");
      return;
    }
    toast("ok", "User created");
    navigate(userEditPath(result.data.username));
  });

  const rotate = () => runWrite(async () => {
    if (!user) return;
    setSubscriptionError(null);
    const result = await rotateSubToken(user.username);
    const token = result.data;
    if (result.error || !token) {
      const error = result.error ?? "Could not update the subscription URL.";
      setSubscriptionError(error);
      toast("bad", user.sub_token ? "Subscription not rotated" : "Subscription not generated", error);
      return;
    }
    setUser({ ...user, sub_token: token.sub_token, sub_token_created_at: token.created_at });
    toast("ok", user.sub_token ? "Subscription rotated" : "Subscription generated", "Import the new URL into clients");
    void loadLinks(user.username);
  });

  const setStatus = (status: "active" | "disabled") => runWrite(async () => {
    if (!user) return;
    const result = await updateUser(user.username, { status });
    if (result.error || !result.data) {
      toast("bad", status === "disabled" ? "User not disabled" : "User not enabled", result.error ?? undefined);
      return;
    }
    applyUser(result.data, globalFromUser(user));
    toast("ok", status === "disabled" ? "User disabled" : "User enabled", "Applied on the next heartbeat");
  });

  const remove = () => runWrite(async () => {
    if (!user) return;
    const result = await deleteUser(user.username);
    if (result.error) {
      toast("bad", "User not deleted", result.error);
      return;
    }
    toast("ok", "User deleted");
    navigate("/users");
  });

  if (loadError) {
    return (
      <div className="view">
        <ErrorNote>{loadError.message}</ErrorNote>
        <div className="row mt-12" style={{ gap: 8 }}>
          <Link className="btn btn-secondary" to="/users">Back to Users</Link>
          {!loadError.missing && (
            <button className="btn btn-secondary" type="button" onClick={() => setLoadAttempt((current) => current + 1)}>
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  if (nodes === null || (isEdit && !user)) {
    return (
      <div className="view">
        <div className="skel skel-line" style={{ width: "30%" }} />
        <div className="skel skel-line mt-12" style={{ width: "50%" }} />
      </div>
    );
  }

  const state = user ? userState(user) : null;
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
              disabled={busy}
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
            <SubscriptionCardView user={user} error={subscriptionError} busy={busy} onMint={rotate} />
          ) : (
            <div className="card">
              <div className="card-head">
                <span className="title">Subscription</span>
              </div>
              <div className="card-body" style={{ paddingTop: 12 }}>
                <p className="small-2 muted">Copy the subscription URL on the user detail page after creation.</p>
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
                  value={global.expireDate}
                  onChange={(event) => setGlobal({ ...global, expireDate: event.target.value })}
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
                  <button className="btn btn-primary" type="button" disabled={!profileDirty || busy} onClick={() => void saveProfile()}>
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
          body={user?.sub_token ? "The old URL stops working immediately. Clients using it must import the new URL." : undefined}
          confirmLabel={user?.sub_token ? "Rotate now" : "Generate"}
          danger={!!user?.sub_token}
          onClose={() => setPending(null)}
          onConfirm={() => void rotate()}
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
  return {
    status: user.status,
    expireDate: user.expire && user.expire > 0 ? toLocalInput(user.expire).slice(0, 10) : "",
    note: user.note ?? "",
  };
}
