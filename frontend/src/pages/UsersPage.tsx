/**
 * The user list with a per-node membership summary.
 *
 * WHY the summary counts per node: access is stored per (user, node), so
 * "which nodes is this user on, and with how many in/out gains" is the
 * question the list exists to answer, and it must never show a qualified
 * name.
 *
 * WHY panel credentials are not on this page: admin keys are a separate
 * destination (/users/admin-keys); this page is about subscriber accounts
 * and the nodes they may reach.
 */
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router";

import { deleteUser, listNodes, listUsers } from "../api";
import Badge from "../components/Badge";
import ConfirmButton from "../components/ConfirmButton";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Icon from "../components/icons";
import ShareLinksDialog from "../components/ShareLinksDialog";
import { fmtExpire } from "../lib/format";
import type { NodeOut, UserOut } from "../types";

export default function UsersPage() {
  const [users, setUsers] = useState<UserOut[] | null>(null);
  const [nodes, setNodes] = useState<NodeOut[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [shareFor, setShareFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [userResult, nodeResult] = await Promise.all([
      listUsers(),
      listNodes(),
    ]);
    if (userResult.error) {
      setError(userResult.error);
      return;
    }
    setError(null);
    setUsers(userResult.data ?? []);
    setNodes(nodeResult.data ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (username: string) => {
    const result = await deleteUser(username);
    if (result.error) {
      setNotice(`Delete failed: ${result.error}`);
      return;
    }
    setNotice(null);
    await load();
  };

  const activeCount = users?.filter((user) => user.status === "active").length ?? 0;
  const disabledCount =
    users?.filter((user) => user.status === "disabled").length ?? 0;

  return (
    <>
      <div className="vela-pagehead">
        <div className="vela-pagehead__text">
          <h1 className="vela-pagehead__title">Users</h1>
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
          <Link className="vela-btn vela-btn--filled" to="/users/new">
            <Icon name="plus" />
            Add user
          </Link>
        </div>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      {notice && <ErrorNote>{notice}</ErrorNote>}

      <div className="page-body">
        <div className="vela-toolbar">
          <span className="vela-toolbar__meta">
            {users === null ? (
              "Loading…"
            ) : (
              <>
                <span className="vela-num">{users.length}</span> users ·{" "}
                <span className="vela-num">{activeCount}</span> active ·{" "}
                <span className="vela-num">{disabledCount}</span> disabled
              </>
            )}
          </span>
        </div>

        {users === null ? (
          <EmptyState>Loading users…</EmptyState>
        ) : users.length === 0 ? (
          <EmptyState>No users yet — add the first one.</EmptyState>
        ) : (
          <div className="vela-card overflow-hidden">
            <div className="vela-card__body vela-card__body--flush">
              <div className="vela-tablewrap">
                <table
                  className="vela-table vela-table--fixed"
                  style={{ minWidth: "1120px", tableLayout: "fixed" }}
                >
                  <thead>
                    <tr>
                      <th scope="col" className="vela-table__first" style={{ width: "16%" }}>
                        User
                      </th>
                      <th scope="col" style={{ width: "8%" }}>
                        Status
                      </th>
                      <th scope="col" style={{ width: "10%" }}>
                        Expiry
                      </th>
                      <th scope="col" style={{ width: "34%" }}>
                        Nodes
                      </th>
                      <th scope="col" style={{ width: "14%" }}>
                        Note
                      </th>
                      <th
                        scope="col"
                        className="vela-cell--actions"
                        style={{ width: "18%" }}
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => (
                      <tr key={user.username}>
                        <td className="vela-table__first">
                          <div className="vela-stack">
                            <Link
                              className="vela-title-small block max-w-full truncate hover:text-[var(--vela-primary)]"
                              to={`/users/${encodeURIComponent(user.username)}`}
                            >
                              {user.username}
                            </Link>
                            <span className="vela-body-small vela-muted block max-w-full truncate">
                              created{" "}
                              {new Date(user.created_at * 1000).toLocaleDateString()}
                            </span>
                          </div>
                        </td>
                        <td>
                          <Badge tone={user.status === "active" ? "ok" : "idle"}>
                            {user.status}
                          </Badge>
                        </td>
                        <td>
                          <span className="vela-num whitespace-nowrap">
                            {fmtExpire(user.expire)}
                          </span>
                        </td>
                        <td>
                          <span className="vela-inline">
                            {membershipChips(user, nodes)}
                          </span>
                        </td>
                        <td title={user.note ?? ""}>
                          <span className="line-clamp-2 max-w-[14rem] break-words">
                            {user.note || <span className="vela-muted">—</span>}
                          </span>
                        </td>
                        <td className="vela-cell--actions">
                          <span className="vela-inline justify-end">
                            <Link
                              className="vela-btn vela-btn--text vela-btn--sm"
                              to={`/users/${encodeURIComponent(user.username)}`}
                            >
                              Edit
                            </Link>
                            <button
                              type="button"
                              className="vela-btn vela-btn--text vela-btn--sm"
                              onClick={() => setShareFor(user.username)}
                            >
                              Share
                            </button>
                            <ConfirmButton
                              className="vela-iconbtn vela-iconbtn--sm"
                              ariaLabel={`Delete ${user.username}`}
                              message={`Delete user "${user.username}"? Their access rows are removed too.`}
                              onConfirm={() => void remove(user.username)}
                            >
                              <Icon name="trash-2" />
                            </ConfirmButton>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="vela-card__note">
                Deleting a user removes their access rows; their subscription
                URL stops resolving immediately.
              </p>
            </div>
          </div>
        )}
      </div>

      {shareFor && (
        <ShareLinksDialog username={shareFor} onClose={() => setShareFor(null)} />
      )}
    </>
  );
}

/** Readable per-node membership: labels only, counts inside. */
function membershipChips(user: UserOut, nodes: NodeOut[]): ReactNode {
  const chips = Object.entries(user.access).map(([nodeId, access]) => {
    const label = nodes.find((node) => node.id === nodeId)?.label ?? nodeId;
    return (
      <span
        key={nodeId}
        className="vela-chip vela-chip--selected vela-label-medium shrink-0"
      >
        {label} · {access.allowed_inbounds.length} in /{" "}
        {access.allowed_outbounds.length} out
      </span>
    );
  });
  return chips.length > 0 ? chips : <span className="vela-muted">none</span>;
}
