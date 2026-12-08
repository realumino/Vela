/**
 * A monospace, shortened content hash with the full value on hover.
 *
 * WHY shorten: hashes are 64 hex characters and unreadable in a table; the
 * first 8 are enough to compare at a glance and the title carries the rest.
 * The optional label renders as the design's small caps caption that
 * precedes the chip ("desired", "applied").
 */
import { shortHash } from "../lib/format";

export default function HashChip({
  hash,
  label,
}: {
  hash: string | null;
  /** A short lowercase caption, e.g. "desired", "applied". */
  label?: string;
}) {
  return (
    <span className="row" style={{ gap: 6, display: "inline-flex" }}>
      {label && <span className="eyebrow">{label}</span>}
      <span className="hashchip" title={hash ?? undefined}>
        {shortHash(hash)}
      </span>
    </span>
  );
}
