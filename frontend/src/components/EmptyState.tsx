/**
 * The empty state for a legitimately empty pane: glyph, title, body, and
 * an optional action row.
 *
 * WHY distinct from an error: "no config yet" is an expected state, not a
 * failure, and the UI must not dress it as one.
 */
import type { ReactNode } from "react";

import Icon from "./icons";
import type { IconName } from "./icons";

export default function EmptyState({
  title,
  body,
  icon,
  action,
  children,
}: {
  title?: string;
  body?: string;
  icon?: IconName;
  action?: ReactNode;
  /** Legacy form: a single string renders as the title. */
  children?: string;
}) {
  const heading = title ?? children ?? "";
  return (
    <div className="empty">
      {icon && (
        <div className="glyph" aria-hidden="true">
          <Icon name={icon} />
        </div>
      )}
      {heading && <div className="ttl">{heading}</div>}
      {body && <div className="body">{body}</div>}
      {action && <div className="acts">{action}</div>}
    </div>
  );
}
