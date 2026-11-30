/**
 * Create or edit one user, with access as per-node sections.
 *
 * WHY the sections are built from the node list: the admin never types or
 * even sees a qualified name here. Each section is headed by the node's
 * stored label and contains only that node's registered endpoints, which is
 * what keeps the payload stable when an operator renames a config tag.
 *
 * WHY the access map is authoritative: a node left unchecked is omitted
 * from the payload, and the server deletes that access row. The pure rules
 * live in lib/access.ts and are unit-tested; this page is the plumbing.
 */
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useNavigate, useParams } from "react-router";

import {
  createUser,
  getNodeInbounds,
  getNodeOutbounds,
  getUser,
  listNodes,
  updateUser,
} from "../api";
import Badge from "../components/Badge";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import { usePageHeader } from "../components/PageHeader";
import { inputClass, selectClass } from "../components/styles";
import SubscriptionCard from "../components/SubscriptionCard";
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
import type { NodeOut } from "../types";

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
  const [global, setGlobal] = useState<GlobalFields>(BLANK_GLOBAL);
  const [usernameInput, setUsernameInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  usePageHeader(
    isEdit
      ? { title: username!, sub: `Users / ${username}` }
      : { title: "New user", sub: "Users / new" },
  );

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
        setForm(formFromUser(userResult.data, list, nodeEndpoints));
        setGlobal(globalFromUser(userResult.data));
      } else {
        setForm(emptyAccessForm(list));
      }
      setNodes(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [username, isEdit]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (global.hasExpire && !global.expireLocal) {
      setError("Pick an expiry date or uncheck the box.");
      return;
    }
    const expire = global.hasExpire ? fromLocalInput(global.expireLocal) : null;
    const access = toAccessPayload(form);
    setBusy(true);
    setError(null);
    const result = isEdit
      ? await updateUser(username!, {
          status: global.status,
          expire,
          note: global.note || null,
          access,
        })
      : await createUser({
          username: usernameInput.trim(),
          status: global.status,
          expire,
          note: global.note || null,
          access,
        });
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    navigate("/users");
  };

  if (nodes === null) {
    return <EmptyState>Loading user…</EmptyState>;
  }

  return (
    <>
      <div className="vela-pagehead">
        <div className="vela-pagehead__text">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="vela-pagehead__title min-w-0 truncate">
              {isEdit ? username : "New user"}
            </h1>
            {isEdit && (
              <Badge tone={global.status === "active" ? "ok" : "idle"}>
                {global.status}
              </Badge>
            )}
          </div>
        </div>
        <div className="vela-pagehead__actions">
          <button
            type="button"
            className="vela-btn vela-btn--text"
            onClick={() => navigate("/users")}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="user-form"
            className="vela-btn vela-btn--filled"
            disabled={busy}
          >
            <Icon name={isEdit ? "check" : "plus"} />
            {busy ? "Saving…" : isEdit ? "Save changes" : "Create user"}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      <form id="user-form" onSubmit={submit}>
        <div className="page-split">
          <div className="page-split__main">
            <section className="vela-card" aria-labelledby="user-card-title">
              <div className="vela-card__head">
                <h2 className="vela-card__title" id="user-card-title">
                  User
                </h2>
                {isEdit && (
                  <span className="vela-card__meta">{username}</span>
                )}
              </div>
              <div className="vela-card__body flex flex-col gap-5">
                {isEdit ? (
                  <Field
                    label="Username"
                    hint="The username is permanent; it cannot be changed after creation."
                  >
                    <input
                      className={`${inputClass} vela-field__input--mono`}
                      value={username}
                      placeholder=" "
                      disabled
                      aria-label="Username"
                    />
                  </Field>
                ) : (
                  <Field
                    label="Username"
                    hint="At most 32 characters; no spaces and no '@'."
                  >
                    <input
                      className={`${inputClass} vela-field__input--mono`}
                      placeholder=" "
                      value={usernameInput}
                      autoComplete="off"
                      spellCheck="false"
                      onChange={(event) => setUsernameInput(event.target.value)}
                      aria-label="Username"
                    />
                  </Field>
                )}

                <Field label="Note" hint={isEdit ? undefined : "Optional."}>
                  <input
                    className={inputClass}
                    placeholder=" "
                    value={global.note}
                    autoComplete="off"
                    onChange={(event) =>
                      setGlobal({ ...global, note: event.target.value })
                    }
                    aria-label="Note"
                  />
                </Field>

                <Field label="Status">
                  <select
                    className={selectClass}
                    value={global.status}
                    onChange={(event) =>
                      setGlobal({ ...global, status: event.target.value })
                    }
                  >
                    <option value="active">active</option>
                    <option value="disabled">disabled</option>
                  </select>
                </Field>

                <div className="flex flex-col gap-3.5">
                  <label className="vela-check vela-label-large">
                    <input
                      type="checkbox"
                      checked={global.hasExpire}
                      onChange={(event) =>
                        setGlobal({ ...global, hasExpire: event.target.checked })
                      }
                    />
                    <span>Expires at a date</span>
                  </label>
                  {global.hasExpire && (
                    <Field label="Expiry" hint="Leave empty for no expiry.">
                      <input
                        type="datetime-local"
                        className={`${inputClass} vela-field__input--mono`}
                        placeholder=" "
                        value={global.expireLocal}
                        onChange={(event) =>
                          setGlobal({
                            ...global,
                            expireLocal: event.target.value,
                          })
                        }
                        aria-label="Expiry date"
                      />
                    </Field>
                  )}
                </div>
              </div>
            </section>

            <section className="vela-card" aria-labelledby="access-card-title">
              <div className="vela-card__head">
                <h2 className="vela-card__title" id="access-card-title">
                  Access by node
                </h2>
                <span className="vela-card__meta">
                  {nodes.length} node{nodes.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="vela-card__body vela-card__body--flush">
                {nodes.length === 0 ? (
                  <div className="vela-card__body">
                    <span className="vela-body-small vela-muted">
                      No nodes exist yet — create one first.
                    </span>
                  </div>
                ) : (
                  <div>
                    {nodes.map((node) => (
                      <AccessSection
                        key={node.id}
                        node={node}
                        section={form[node.id]}
                        endpoints={endpoints[node.id] ?? NO_ENDPOINTS}
                        onToggleNode={() =>
                          setForm((current) => toggleNode(current, node.id))
                        }
                        onToggleOption={(list, id) =>
                          setForm((current) =>
                            toggleOption(current, node.id, list, id),
                          )
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
              <p className="vela-card__note">
                Access is authoritative: a node left unchecked is removed from
                the user&apos;s access map on save. BLOCK is never offered — it is
                the fallback route.
              </p>
            </section>
          </div>

          <aside className="page-split__rail" aria-label="Subscription">
            {isEdit ? (
              <SubscriptionCard username={username!} />
            ) : (
              <div className="vela-card vela-card--tonal">
                <div className="vela-card__head">
                  <h2 className="vela-card__title">Subscription</h2>
                  <span className="vela-card__meta">after creation</span>
                </div>
                <div className="vela-card__body">
                  <p className="vela-body-small vela-muted">
                    A subscription URL is minted after the user exists; generate
                    or rotate it from the user page.
                  </p>
                </div>
              </div>
            )}
          </aside>
        </div>
      </form>
    </>
  );
}

/** One node's membership and endpoint checkboxes. */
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
    <div className="border-t border-[var(--vela-outline-variant)] first:border-t-0">
      <div className="flex items-center justify-between gap-4 px-5 py-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="vela-title-small min-w-0 truncate">
              {node.label}
            </span>
            {authorized ? (
              <Badge tone="ok">authorized</Badge>
            ) : node.has_config ? (
              <Badge tone="idle">no access</Badge>
            ) : (
              <Badge tone="idle">no config</Badge>
            )}
          </div>
          <p className="flex min-w-0 flex-wrap items-center gap-2 m-0">
            <span className="vela-mono">{node.id}</span>
            <span className="vela-body-small vela-muted">
              {endpoints.inbounds.length} inbound
              {endpoints.inbounds.length === 1 ? "" : "s"} ·{" "}
              {assignableExits(endpoints)} exit
              {assignableExits(endpoints) === 1 ? "" : "s"}
            </span>
          </p>
        </div>
        <label className="vela-switch">
          <input
            type="checkbox"
            checked={authorized}
            onChange={onToggleNode}
            aria-label={`Authorize this user on ${node.label}`}
          />
          <span className="vela-switch__track">
            <span className="vela-switch__thumb" />
          </span>
        </label>
      </div>
      {authorized && section && (
        <div className="grid gap-x-6 gap-y-4 border-t border-[var(--vela-outline-variant)] bg-[var(--vela-surface-container-low)] px-5 pb-4 pt-3.5 md:grid-cols-2">
          <OptionList
            label="Allowed inbounds"
            options={optionsFor("inbound", endpoints, section.allowedInbounds)}
            checked={section.allowedInbounds}
            onToggle={(id) => onToggleOption("inbound", id)}
          />
          <OptionList
            label="Allowed exits"
            options={optionsFor("outbound", endpoints, section.allowedOutbounds)}
            checked={section.allowedOutbounds}
            onToggle={(id) => onToggleOption("outbound", id)}
          />
        </div>
      )}
    </div>
  );
}

/** Exits a user may be assigned: BLOCK is the fallback route, never an exit. */
function assignableExits(endpoints: NodeEndpoints): number {
  return endpoints.outbounds.filter((outbound) => outbound.kind !== "block").length;
}

/** A column of endpoint checkboxes with an empty state. */
function OptionList({
  label,
  options,
  checked,
  onToggle,
}: {
  label: string;
  options: ReturnType<typeof optionsFor>;
  checked: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <p className="vela-label-medium vela-muted m-0">{label}</p>
      {options.length === 0 ? (
        <span className="vela-body-small vela-muted">
          None available — the node has no config, or declares none.
        </span>
      ) : (
        options.map((option) => (
          <label key={option.id} className="vela-check">
            <input
              type="checkbox"
              checked={checked.includes(option.id)}
              onChange={() => onToggle(option.id)}
            />
            <span>{option.label}</span>
            {option.missing && <Badge tone="warn">missing</Badge>}
            <span className="vela-mono vela-muted">{option.detail}</span>
          </label>
        ))
      )}
    </div>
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
