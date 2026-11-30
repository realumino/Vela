import { Link } from "react-router";

import Icon from "../components/icons";

/** Rendered for any /admin path the router does not know. */
export default function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-1 items-center justify-center py-16">
      <div className="vela-card flex w-full max-w-[440px] flex-col items-center gap-3 p-8 text-center">
        <span className="vela-headline-large vela-muted">404</span>
        <h1 className="vela-title-large">Page not found</h1>
        <p className="vela-body-medium vela-muted">
          The admin route does not exist. It may have been removed or mistyped.
        </p>
        <Link className="vela-btn vela-btn--filled" to="/nodes">
          <Icon name="arrow-left" />
          Back to nodes
        </Link>
      </div>
    </div>
  );
}
