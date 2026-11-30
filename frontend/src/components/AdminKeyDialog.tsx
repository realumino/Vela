/**
 * The one-time admin key display.
 *
 * WHY it mirrors TokenDialog instead of reusing it: the shape is the same
 * (plaintext shown once, copy button, nothing stored), but a node token
 * comes with a cloud-init document an admin key must never have — one
 * component per credential keeps each honest about what it carries.
 */
import CopyButton from "./CopyButton";
import Icon from "./icons";
import Modal from "./Modal";
import type { AdminKeyCreatedOut } from "../types";

export default function AdminKeyDialog({
  minted,
  onClose,
}: {
  minted: AdminKeyCreatedOut;
  onClose: () => void;
}) {
  return (
    <Modal
      title={`Admin key for ${minted.label}`}
      description="Shown once — the plane stores only its hash."
      icon="key-round"
      onClose={onClose}
      footer={
        <>
          <CopyButton text={minted.token} label="Copy key" />
          <button
            type="button"
            className="vela-btn vela-btn--filled"
            onClick={onClose}
          >
            Done
          </button>
        </>
      }
    >
      <p className="vela-body-medium">
        Paste this key at the panel&apos;s login, or send it as{" "}
        <code className="vela-mono">Authorization: Bearer</code>. The label
        stays visible in the key list; the key itself cannot be recovered after
        this dialog closes.
      </p>
      <div className="nodet-block">
        <span className="vela-label-medium vela-muted">Key</span>
        <code className="vela-uri">{minted.token}</code>
      </div>
      <div className="vela-banner vela-banner--warning" role="note">
        <Icon name="alert-triangle" />
        <span>This is the only time the plaintext exists in the panel.</span>
      </div>
    </Modal>
  );
}
