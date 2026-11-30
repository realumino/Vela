/**
 * The users authorized on one node.
 *
 * WHY it filters the global user list instead of a dedicated endpoint: the
 * API has no per-node user list, and the M5 decision is to prove the
 * existing surface is enough. Membership is the presence of an
 * `access[nodeId]` entry, which is exactly what the server stores.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router";

import { listUsers } from "../api";
import Badge from "../components/Badge";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Icon from "../components/icons";
import ShareLinksDialog from "../components/ShareLinksDialog";
import { fmtExpire } from "../lib/format";
import type { UserOut } from "../types";
import type { NodeOutletContext } from "./NodeLayout";

export default function NodeUsersPage() {
  const { nodeId } = useOutletContext<NodeOutletContext>();
  const [members, setMembers] = useState<UserOut[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareFor, setShareFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await listUsers();
    if (result.error) {
      setError(result.error);
      return;
    }
    setError(null);
    setMembers((result.data ?? []).filter((user) => user.access[nodeId]));
  }, [nodeId]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <div className="page-body">
        <div className="vela-toolbar">
          <span className="vela-toolbar__meta">
            {members === null ? (
              "Loading…"
            ) : (
              <>
                <span className="vela-num">{members.length}</span>{" "}
                user{members.length === 1 ? "" : "s"} authorized on this node
              </>
            )}
          </span>
          <span className="vela-inline">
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
          </span>
        </div>

        {error && <ErrorNote>{error}</ErrorNote>}

        {members === null ? (
          <EmptyState>Loading users…</EmptyState>
        ) : members.length === 0 ? (
          <EmptyState>No user is authorized on this node yet.</EmptyState>
        ) : (
          <div className="vela-card">
            <div className="vela-card__body vela-card__body--flush">
              <div className="vela-tablewrap">
                <table
                  className="vela-table"
                  aria-label="Users with an access row on this node"
                >
                  <thead>
                    <tr>
                      <th scope="col" className="vela-table__first">
                        User
                      </th>
                      <th scope="col">Status</th>
                      <th scope="col">Expiry</th>
                      <th scope="col">Inbounds</th>
                      <th scope="col">Outbounds</th>
                      <th scope="col" className="vela-cell--actions">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((user) => {
                      const access = user.access[nodeId];
                      const userPath = `/users/${encodeURIComponent(user.username)}`;
                      return (
                        <tr key={user.username}>
                          <td className="vela-table__first">
                            <div className="vela-stack">
                              <Link
                                className="vela-title-small block max-w-full truncate hover:text-[var(--vela-primary)]"
                                to={userPath}
                              >
                                {user.username}
                              </Link>
                              <span className="vela-body-small vela-muted block max-w-full truncate">
                                created{" "}
                                {new Date(
                                  user.created_at * 1000,
                                ).toLocaleDateString()}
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
                          <td className="vela-cell--mono">
                            {access.allowed_inbounds.join(", ") || "—"}
                          </td>
                          <td className="vela-cell--mono">
                            {access.allowed_outbounds.join(", ") || "—"}
                          </td>
                          <td className="vela-cell--actions">
                            <span className="vela-inline justify-end">
                              <Link
                                className="vela-btn vela-btn--text vela-btn--sm"
                                to={userPath}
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
                              <Link
                                to={userPath}
                                className="vela-iconbtn vela-iconbtn--sm"
                                aria-label={`Open ${user.username}`}
                              >
                                <Icon name="chevron-right" />
                              </Link>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="vela-card__note">
                Membership is the presence of an access row for this node;
                removing it on the user page takes effect on the next
                subscription read.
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
