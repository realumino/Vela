import { Link } from "react-router";

/** Rendered for any /admin path the router does not know. */
export default function NotFoundPage() {
  return (
    <div className="view">
      <div className="login-wrap" style={{ minHeight: "70vh" }}>
        <div className="login-card" style={{ width: "min(440px, 100%)", textAlign: "center" }}>
          <h1 style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>404</h1>
          <p className="login-sub">The admin route does not exist. It may have been removed or mistyped.</p>
          <Link className="btn btn-primary btn-lg" to="/overview" style={{ marginTop: 18 }}>
            Back to Overview
          </Link>
        </div>
      </div>
    </div>
  );
}
