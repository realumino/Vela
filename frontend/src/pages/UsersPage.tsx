/**
 * The user list: one row per subscriber account, filtered by state.
 *
 * WHY the row menu carries the account actions: rotate subscription,
 * enable/disable and delete are one-click decisions the admin makes from
 * the list; the detail page is for access editing.
 *
 * WHY panel credentials are not on this page: admin keys are a separate
 * destination (/keys); this page is about subscriber accounts and the
 * nodes they may reach.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";


import { deleteUser, listUsers, rotateSubToken, updateUser } from "../api";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Icon from "../components/icons";
import Menu from "../components/Menu";
import { toast } from "../lib/toast";
import { userState } from "../lib/overview";
import { subscriptionUrl } from "../lib/subscription";
import { fmtExpire, relativeTime } from "../lib/format";
import { usePageTitle } from "../lib/usePageTitle";
import type { AccessOut, UserOut } from "../types";

type UserFilter = "all" | "active" | "disabled" | "expired";

function accessBrief(user: UserOut): string {
  const entries = Object.values(user.access);
  if (entries.length === 0) return "no access";
  const inboundCount = entries.reduce((sum, access) => sum + access.allowed_inbounds.length, 0);
  const outboundCount = entries.reduce((sum, access) => sum + access.allowed_outbounds.length, 0);
  return `${entries.length} node${entries.length === 1 ? "" : "s"} · ${inboundCount} in · ${outboundCount} out`;
}

export default function UsersPage() {
  usePageTitle("Users");
  const [users, setUsers] = useState<UserOut[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<UserFilter>("all");
  const [menuFor, setMenuFor] = useState<{ username: string; anchor: HTMLElement } | null>(null);
  const [pending, setPending] = useState<
    { kind: "rotate" | "disable" | "delete"; user: UserOut } | null
  >(null);

  const load = useCallback(async () => {
    const result = await listUsers();
    if (result.error) {
      setError(result.error);
      return;
    }
    setError(null);
    setUsers(result.data ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts: Record<UserFilter, number> = { all: 0, active: 0, disabled: 0, expired: 0 };
  for (const user of users ?? []) {
    counts.all += 1;
    counts[userState(user)] += 1;
  }
  const visible = (users ?? []).filter(
    (user) => filter === "all" || userState(user) === filter,
  );

  const rotate = async (user: UserOut) => {
    const result = await rotateSubToken(user.username);
    if (result.error || !result.data) {
      toast("bad", "Subscription not rotated", result.error ?? undefined);
      return;
    }
    toast("ok", user.sub_token ? "Subscription rotated" : "Subscription generated", "Import the new URL into clients");
    await load();
  };

  const setStatus = async (user: UserOut, status: "active" | "disabled") => {
    const body = {
      status,
      expire: user.expire,
      note: user.note,
      access: Object.fromEntries(
        Object.entries(user.access).map(([nodeId, access]) => [nodeId, toAccessIn(access)]),
      ),
    };
    const result = await updateUser(user.username, body);
    if (result.error) {
      toast("bad", status === "disabled" ? "User not disabled" : "User not enabled", result.error);
      return;
    }
    toast("ok", status === "disabled" ? "User disabled" : "User enabled", "Applied on the next heartbeat");
    await load();
  };

  const remove = async (user: UserOut) => {
    const result = await deleteUser(user.username);
    if (result.error) {
      toast("bad", "User not deleted", result.error);
      return;
    }
    toast("ok", "User deleted");
    await load();
  };

  return (
    <div className="view">
      <div className="page-head">
        <div className="grow">
          <h1 className="page-title">Users</h1>
          <p className="page-sub">Each user has an access map of nodes, inbounds and exits.</p>
        </div>
        <div className="actions">
          <Link className="btn btn-primary" to="/users/new">
            <Icon name="plus" />
            Add user
          </Link>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      {users !== null && users.length > 0 && (
        <div className="chips" style={{ marginBottom: 12 }} role="group" aria-label="Filter users">
          {(
            [
              ["all", "All"],
              ["active", "Active"],
              ["disabled", "Disabled"],
              ["expired", "Expired"],
            ] as const
          ).map(([value, label]) => (
            <button key={value} type="button" className="chip" aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {label} <span className="n">{counts[value]}</span>
            </button>
          ))}
        </div>
      )}

      <div className="card">
        {users === null ? (
          <div style={{ padding: "14px 18px 18px" }}>
            <div className="skel skel-row" />
            <div className="skel skel-row" />
            <div className="skel skel-row" style={{ width: "86%" }} />
          </div>
        ) : users.length === 0 ? (
          <EmptyState
            icon="user"
            title="No users yet"
            body="Create a user, grant access, then generate a subscription URL."
            action={
              <Link className="btn btn-primary" to="/users/new">
                <Icon name="plus" />
                Add user
              </Link>
            }
          />
        ) : (
          <div className="scroll-x">
            <table className="tbl">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Status</th>
                  <th>Expires</th>
                  <th>Access</th>
                  <th>Subscription</th>
                  <th>Created</th>
                  <th className="ta-r">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((user) => (
                  <UserRow key={user.username} user={user} onMenu={(anchor) => setMenuFor({ username: user.username, anchor })} />
                ))}
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <div className="small-2 muted" style={{ padding: "6px 0" }}>
                        No users match this filter.
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {menuFor && (
        <UserMenu
          user={(users ?? []).find((user) => user.username === menuFor.username)!}
          anchor={menuFor.anchor}
          onClose={() => setMenuFor(null)}
          onRotate={() => setPending({ kind: "rotate", user: (users ?? []).find((u) => u.username === menuFor.username)! })}
          onDisable={() => setPending({ kind: "disable", user: (users ?? []).find((u) => u.username === menuFor.username)! })}
          onEnable={() => {
            const user = (users ?? []).find((u) => u.username === menuFor.username)!;
            setMenuFor(null);
            void setStatus(user, "active");
          }}
          onDelete={() => setPending({ kind: "delete", user: (users ?? []).find((u) => u.username === menuFor.username)! })}
        />
      )}

      {pending?.kind === "rotate" && (
        <ConfirmDialog
          title={pending.user.sub_token ? "Rotate subscription URL?" : "Generate subscription URL?"}
          body="The old URL stops working immediately. Clients using it must import the new URL."
          confirmLabel={pending.user.sub_token ? "Rotate now" : "Generate"}
          danger={!!pending.user.sub_token}
          onClose={() => setPending(null)}
          onConfirm={() => {
            setPending(null);
            void rotate(pending.user);
          }}
        />
      )}
      {pending?.kind === "disable" && (
        <ConfirmDialog
          title={`Disable ${pending.user.username}?`}
          body="The user is removed from the running config on every node. The row, access and subscription URL are kept."
          confirmLabel="Disable user"
          danger
          onClose={() => setPending(null)}
          onConfirm={() => {
            setPending(null);
            void setStatus(pending.user, "disabled");
          }}
        />
      )}
      {pending?.kind === "delete" && (
        <ConfirmDialog
          title={`Delete ${pending.user.username}?`}
          body="Removes the user, their access entries and their subscription URL. Clients with that URL receive an empty subscription."
          confirmLabel="Delete user"
          danger
          onClose={() => setPending(null)}
          onConfirm={() => {
            setPending(null);
            void remove(pending.user);
          }}
        />
      )}
    </div>
  );
}

/* PUT replaces membership wholesale; uuids are server-generated and not sent. */
function toAccessIn(access: AccessOut): { allowed_inbounds: string[]; allowed_outbounds: string[] } {
  return { allowed_inbounds: access.allowed_inbounds, allowed_outbounds: access.allowed_outbounds };
}

function UserRow({
  user,
  onMenu,
}: {
  user: UserOut;
  onMenu: (anchor: HTMLElement) => void;
}) {
  const navigate = useNavigate();
  const state = userState(user);
  const url = subscriptionUrl(window.location.origin, user.sub_token);

  return (
    <tr
      className="rowlink"
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("button, a, input, select")) return;
        navigate(`/users/${encodeURIComponent(user.username)}`);
      }}
    >
      <td>
        <div className="cell-main mono" style={{ fontSize: 13 }}>
          {user.username}
        </div>
      </td>
      <td>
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
      </td>
      <td>
        {user.expire ? (
          <span className="cell-mono">{fmtExpire(user.expire)}</span>
        ) : (
          <span className="dim small-2">never</span>
        )}
      </td>
      <td>
        <span className="cell-mono">{accessBrief(user)}</span>
      </td>
      <td>
        {user.sub_token ? (
          <div className="row" style={{ gap: 4 }}>
            <span className="cell-mono">
              rotated {user.sub_token_created_at ? relativeTime(user.sub_token_created_at) : "—"}
            </span>
            <button
              type="button"
              className="copybtn"
              aria-label="Copy subscription URL"
              onClick={() => {
                void navigator.clipboard.writeText(url ?? "").then(
                  () => toast("ok", "Subscription URL copied"),
                  () => toast("bad", "Copy failed"),
                );
              }}
            >
              <Icon name="copy" />
            </button>
          </div>
        ) : (
          <Link className="link-ink small-2" to={`/users/${encodeURIComponent(user.username)}`}>
            Generate
            <span className="mono" style={{ color: "var(--fg-4)" }}>
              {" "}
              →
            </span>
          </Link>
        )}
      </td>
      <td className="cell-mono">{new Date(user.created_at * 1000).toISOString().slice(0, 10)}</td>
      <td className="ta-r">
        <button
          type="button"
          className="btn-icon"
          aria-label={`Actions for ${user.username}`}
          aria-haspopup="true"
          onClick={(event) => onMenu(event.currentTarget)}
        >
          <Icon name="dots" />
        </button>
      </td>
    </tr>
  );
}

function UserMenu({
  user,
  anchor,
  onClose,
  onRotate,
  onDisable,
  onEnable,
  onDelete,
}: {
  user: UserOut;
  anchor: HTMLElement;
  onClose: () => void;
  onRotate: () => void;
  onDisable: () => void;
  onEnable: () => void;
  onDelete: () => void;
}) {
  const navigate = useNavigate();
  const url = subscriptionUrl(window.location.origin, user.sub_token);
  return (
    <Menu
      anchor={anchor}
      onClose={onClose}
      items={[
        {
          icon: "chev-r",
          label: "Open user",
          onSelect: () => navigate(`/users/${encodeURIComponent(user.username)}`),
        },
        ...(user.sub_token
          ? [
              {
                icon: "copy" as const,
                label: "Copy subscription URL",
                onSelect: () => {
                  void navigator.clipboard.writeText(url ?? "").then(
                    () => toast("ok", "Subscription URL copied"),
                    () => toast("bad", "Copy failed"),
                  );
                },
              },
            ]
          : []),
        { icon: "rotate", label: user.sub_token ? "Rotate subscription…" : "Generate subscription…", onSelect: onRotate },
        "sep",
        {
          icon: "user" as const,
          label: user.status === "disabled" ? "Enable user" : "Disable user…",
          onSelect: user.status === "disabled" ? onEnable : onDisable,
        },
        { icon: "trash" as const, label: "Delete user…", danger: true, onSelect: onDelete },
      ]}
    />
  );
}
