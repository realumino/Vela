/**
 * The application shell: sign-in gate, sidebar, and the complete route
 * table.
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
 *
 * WHY there is no top app bar: the design puts each page's title into the
 * page itself (page-head, crumbs), and the sidebar carries the brand and
 * identity rows.
 */
import { useEffect, useState } from "react";
import { Navigate, NavLink, Route, Routes } from "react-router";

import { getStatus } from "./api";
import { clearAdminKey, getAdminKey, onAuthChange } from "./lib/auth";
import Icon, { BrandMark } from "./components/icons";
import ThemeToggle from "./components/ThemeToggle";
import ToastRoot from "./components/ToastRoot";
import AdminKeysPage from "./pages/AdminKeysPage";
import CertificatesPage from "./pages/CertificatesPage";
import FleetPage from "./pages/FleetPage";
import LoginPage from "./pages/LoginPage";
import NamesPage from "./pages/NamesPage";
import NodeCertsPage from "./pages/NodeCertsPage";
import NodeConfigPage from "./pages/NodeConfigPage";
import NodeKeysPage from "./pages/NodeKeysPage";
import NodeLayout from "./pages/NodeLayout";
import NodeLinksPage from "./pages/NodeLinksPage";
import NodeOverviewPage from "./pages/NodeOverviewPage";
import NodeSettingsPage from "./pages/NodeSettingsPage";
import NotFoundPage from "./pages/NotFoundPage";
import OverviewPage from "./pages/OverviewPage";
import UserEditPage from "./pages/UserEditPage";
import UsersPage from "./pages/UsersPage";

export default function App() {
  const [key, setKey] = useState(getAdminKey());

  useEffect(
    () =>
      onAuthChange(() => {
        setKey(getAdminKey());
      }),
    [],
  );

  if (!key) {
    return (
      <div className="app fullbleed">
        <div className="view">
          <LoginPage onLogin={() => setKey(getAdminKey())} />
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="app">
        <Sidebar />
        <main className="main">
          <Routes>
            <Route path="/" element={<Navigate to="/overview" replace />} />
            <Route path="/overview" element={<OverviewPage />} />
            <Route path="/nodes" element={<FleetPage />} />
            <Route path="/nodes/:nodeId" element={<NodeLayout />}>
              <Route index element={<NodeOverviewPage />} />
              <Route path="overview" element={<NodeOverviewPage />} />
              <Route path="config" element={<NodeConfigPage />} />
              <Route path="certs" element={<NodeCertsPage />} />
              <Route path="links" element={<NodeLinksPage />} />
              <Route path="reality" element={<NodeKeysPage />} />
              <Route path="settings" element={<NodeSettingsPage />} />
              {/* Old addresses keep resolving after the IA rename. */}
              <Route path="keys" element={<Navigate to="reality" replace />} />
              <Route path="users" element={<Navigate to="/users" replace />} />
            </Route>
            <Route path="/certificates" element={<CertificatesPage />} />
            <Route path="/certificates/domains" element={<CertificatesPage />} />
            <Route path="/certificates/dns" element={<CertificatesPage />} />
            <Route path="/certs" element={<Navigate to="/certificates" replace />} />
            <Route path="/naming" element={<NamesPage />} />
            <Route path="/names" element={<Navigate to="/naming" replace />} />
            <Route path="/keys" element={<AdminKeysPage />} />
            <Route path="/users/admin-keys" element={<Navigate to="/keys" replace />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/users/new" element={<UserEditPage />} />
            <Route path="/users/:username/edit" element={<UserEditPage />} />
            <Route path="/users/:username" element={<UserEditPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>
      </div>
      <ToastRoot />
    </>
  );
}

/**
 * The sidebar: brand row with the theme switch, primary destinations with
 * live counts, and the signed-in identity with sign-out.
 */
function Sidebar() {
  const [counts, setCounts] = useState<{ nodes: number; users: number } | null>(null);

  useEffect(() => {
    let alive = true;
    getStatus().then((result) => {
      if (alive && result.data) {
        setCounts({ nodes: result.data.node_count, users: result.data.user_count });
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <aside className="sidebar">
      <div className="brand">
        <BrandMark />
        <span className="name">Vela</span>
        <ThemeToggle />
      </div>
      <nav className="nav" aria-label="Primary">
        <NavItem to="/overview" icon="overview" label="Overview" end />
        <NavItem to="/nodes" icon="node" label="Nodes" end count={counts?.nodes} />
        <NavItem to="/users" icon="user" label="Users" end count={counts?.users} />
        <span className="group eyebrow">System</span>
        <NavItem to="/certificates" icon="cert" label="Certificates" />
        <NavItem to="/naming" icon="name" label="Naming" />
        <NavItem to="/keys" icon="key" label="Admin keys" />
      </nav>
      <div className="sidebar-foot">
        <div className="whoami">
          <span className="avatar" aria-hidden="true">
            A
          </span>
          <span className="grow">
            <span className="id" style={{ display: "block" }}>
              Admin
            </span>
            <span className="sub">admin key</span>
          </span>
          <button type="button" className="btn-icon" aria-label="Sign out" title="Sign out" onClick={clearAdminKey}>
            <Icon name="signout" />
          </button>
        </div>
      </div>
    </aside>
  );
}

function NavItem({
  to,
  icon,
  label,
  count,
  end = false,
}: {
  to: string;
  icon: "overview" | "node" | "user" | "cert" | "name" | "key";
  label: string;
  count?: number;
  end?: boolean;
}) {
  return (
    <NavLink to={to} end={end} className={({ isActive }) => (isActive ? "active" : undefined)}>
      <Icon name={icon} />
      {label}
      {count !== undefined && <span className="count">{count}</span>}
    </NavLink>
  );
}
