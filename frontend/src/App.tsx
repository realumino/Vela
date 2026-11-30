/**
 * The application shell: sign-in gate, navigation rail, top app bar, and
 * the complete route table.
 *
 * WHY every route lives in this one file: the URL is the admin's state.
 * Each page is a refreshable address (e.g. /admin/nodes/tokyo01/config),
 * so the table below is the whole map of the app and there is no
 * navigation path hidden inside a component.
 *
 * WHY the gate sits above the router and not as a route: keeping the
 * route table mounted behind one conditional means a deep link that is
 * refreshed after sign-in re-enters through the same table — no route is
 * ever "the page behind login".
 */
import { useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router";

import { clearAdminKey, getAdminKey, onAuthChange } from "./lib/auth";
import Icon, { BrandMark } from "./components/icons";
import {
  PageHeaderContext,
  type PageHeaderValue,
} from "./components/PageHeader";
import AdminKeysPage from "./pages/AdminKeysPage";
import CertificatesPage from "./pages/CertificatesPage";
import FleetPage from "./pages/FleetPage";
import LoginPage from "./pages/LoginPage";
import NodeCertsPage from "./pages/NodeCertsPage";
import NodeConfigPage from "./pages/NodeConfigPage";
import NodeKeysPage from "./pages/NodeKeysPage";
import NodeLayout from "./pages/NodeLayout";
import NodeLinksPage from "./pages/NodeLinksPage";
import NamesPage from "./pages/NamesPage";
import NodeUsersPage from "./pages/NodeUsersPage";
import NotFoundPage from "./pages/NotFoundPage";
import UserEditPage from "./pages/UserEditPage";
import UsersPage from "./pages/UsersPage";

export default function App() {
  const [key, setKey] = useState(getAdminKey());
  const [header, setHeader] = useState<PageHeaderValue | null>(null);

  useEffect(
    () =>
      onAuthChange(() => {
        setKey(getAdminKey());
      }),
    [],
  );

  if (!key) {
    return <LoginPage onLogin={() => setKey(getAdminKey())} />;
  }

  return (
    <PageHeaderContext.Provider value={setHeader}>
      <div className="vela-app">
        <Rail />
        <div className="vela-main">
          <Topbar header={header} />
          <div className="vela-scroll">
            <div className="vela-content">
              <Routes>
                <Route path="/" element={<Navigate to="/nodes" replace />} />
                <Route path="/certs" element={<CertificatesPage />} />
                <Route path="/names" element={<NamesPage />} />
                <Route path="/nodes" element={<FleetPage />} />
                <Route path="/nodes/:nodeId" element={<NodeLayout />}>
                  <Route index element={<Navigate to="config" replace />} />
                  <Route path="config" element={<NodeConfigPage />} />
                  <Route path="keys" element={<NodeKeysPage />} />
                  <Route path="certs" element={<NodeCertsPage />} />
                  <Route path="users" element={<NodeUsersPage />} />
                  <Route path="links" element={<NodeLinksPage />} />
                </Route>
                <Route path="/users" element={<UsersPage />} />
                <Route path="/users/admin-keys" element={<AdminKeysPage />} />
                <Route path="/users/new" element={<UserEditPage />} />
                <Route path="/users/:username" element={<UserEditPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
              <footer className="vela-footer">
                <span>Vela</span>
                <span>Admin API · v1</span>
              </footer>
            </div>
          </div>
        </div>
      </div>
    </PageHeaderContext.Provider>
  );
}

/** The navigation rail: brand, primary destinations, and sign-out. */
function Rail() {
  const { pathname } = useLocation();
  return (
    <aside className="vela-rail" aria-label="Primary">
      <Link className="vela-rail__brand" to="/nodes" aria-label="Vela home">
        <span className="vela-rail__mark" aria-hidden="true">
          <BrandMark />
        </span>
        <span className="vela-rail__wordmark">Vela</span>
      </Link>

      <nav className="vela-rail__nav" aria-label="Destinations">
        <RailLink
          to="/nodes"
          icon="server"
          active={pathname.startsWith("/nodes")}
          label="Nodes"
        />
        <RailLink
          to="/certs"
          icon="shield-check"
          active={pathname.startsWith("/certs")}
          label="Certificates"
        />
        <RailLink
          to="/names"
          icon="pencil"
          active={pathname.startsWith("/names")}
          label="Names"
        />
        <RailLink
          to="/users"
          icon="users"
          active={
            pathname.startsWith("/users") &&
            !pathname.startsWith("/users/admin-keys")
          }
          label="Users"
        />
        <RailLink
          to="/users/admin-keys"
          icon="key-round"
          active={pathname.startsWith("/users/admin-keys")}
          label="Admin keys"
        />
      </nav>

      <div className="vela-rail__foot">
        <button
          type="button"
          className="vela-avatar"
          title="Sign out"
          aria-label="Sign out"
          onClick={clearAdminKey}
        >
          A
        </button>
      </div>
    </aside>
  );
}

/** One destination in the rail, marked active from the current path. */
function RailLink({
  to,
  icon,
  active,
  label,
}: {
  to: string;
  icon: "server" | "shield-check" | "users" | "pencil" | "key-round";
  active: boolean;
  label: string;
}) {
  return (
    <Link
      className="vela-rail__item"
      to={to}
      data-active={active ? "true" : undefined}
      aria-current={active ? "page" : undefined}
    >
      <span className="vela-rail__icon">
        <Icon name={icon} />
      </span>
      <span className="vela-rail__label">{label}</span>
    </Link>
  );
}

/**
 * The top app bar: the current destination's title and subtitle, plus the
 * environment badge and the signed-in identity.
 */
function Topbar({ header }: { header: PageHeaderValue | null }) {
  const { pathname } = useLocation();
  const current = header ?? headerFromPath(pathname);
  const parts = pathname.split("/").filter(Boolean);
  const backTo =
    parts[0] === "nodes" && parts[1]
      ? "/nodes"
      : parts[0] === "users" && parts[1] && parts[1] !== "admin-keys"
        ? "/users"
        : null;

  return (
    <header className="vela-topbar">
      {backTo && (
        <Link className="vela-iconbtn" to={backTo} aria-label="Back">
          <Icon name="arrow-left" />
        </Link>
      )}
      <div className="vela-topbar__text">
        <span className="vela-topbar__title">{current.title}</span>
        <span className="vela-topbar__sub">{current.sub}</span>
      </div>
      <div className="vela-topbar__actions">
        <span className="vela-badge vela-badge--outline">Self-hosted</span>
        <span
          className="vela-avatar"
          title="Signed in with an admin key"
          aria-label="Signed in with an admin key"
        >
          A
        </span>
      </div>
    </header>
  );
}

const SECTIONS: Record<string, PageHeaderValue> = {
  nodes: { title: "Nodes", sub: "Fleet" },
  certs: { title: "Certificates", sub: "ACME" },
  names: { title: "Names", sub: "Naming" },
  users: { title: "Users", sub: "Access" },
};

/** The title/subtitle a path implies when its page sets none. */
function headerFromPath(pathname: string): PageHeaderValue {
  const parts = pathname.split("/").filter(Boolean);
  const section = parts[0] ?? "nodes";
  const detail = parts[1];

  if (section === "users" && detail === "admin-keys") {
    return { title: "Admin keys", sub: "Access" };
  }
  if (section === "users" && detail === "new") {
    return { title: "New user", sub: "Users / new" };
  }
  if (section === "users" && detail) {
    return { title: detail, sub: `Users / ${detail}` };
  }
  if (section === "nodes" && detail) {
    return { title: "Node", sub: `Nodes / ${detail}` };
  }
  return SECTIONS[section] ?? { title: "Not found", sub: "Vela" };
}
