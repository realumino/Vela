/**
 * The one-time node token display.
 *
 * WHY it exists: the server stores only a hash, so the plaintext is shown
 * exactly once at mint time. The dialog holds it in component state only —
 * never localStorage, never a log.
 *
 * WHY the boot document is here and not on a docs page: it embeds the token,
 * so it exists only in this response. The operator copies one finished file
 * into their provider's user-data instead of editing a template.
 */
import CopyButton from "./CopyButton";
import Icon from "./icons";
import Modal from "./Modal";
import type { NodeTokenOut } from "../types";

export default function TokenDialog({
  nodeId,
  minted,
  onClose,
}: {
  nodeId: string;
  minted: NodeTokenOut;
  onClose: () => void;
}) {
  return (
    <Modal
      title={`Token for ${nodeId}`}
      description="Shown once — the plane stores only its hash."
      icon="key-round"
      onClose={onClose}
      wide
      footer={
        <>
          <CopyButton text={minted.token} label="Copy token only" />
          <CopyButton text={minted.cloud_init} label="Copy cloud-init" />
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
      <div className="vela-banner vela-banner--warning" role="note">
        <Icon name="alert-triangle" />
        <span>
          The plaintext exists only in this dialog. Either paste the cloud-init
          as your provider&apos;s user-data, or run the enrollment container
          yourself with the token.
        </span>
      </div>
      <div className="nodet-block">
        <span className="vela-label-medium vela-muted">Token</span>
        <code className="vela-uri">{minted.token}</code>
      </div>
      <div className="nodet-block">
        <span className="vela-label-medium vela-muted">Cloud-init</span>
        <p className="vela-body-small vela-muted">
          One finished document for node{" "}
          <code className="vela-mono">{nodeId}</code>: image{" "}
          <code className="vela-mono">{minted.image}</code>, entrypoint{" "}
          <code className="vela-mono">{minted.binary}</code>. It contains the
          token, so treat it as a secret.
        </p>
        <pre className="vela-code">{minted.cloud_init}</pre>
      </div>
    </Modal>
  );
}
