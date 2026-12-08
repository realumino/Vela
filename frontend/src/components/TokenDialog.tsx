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
      title={`Node token · ${nodeId}`}
      description="The token is shown once. Copy it now."
      width={780}
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <div className="note note-danger">
        <Icon name="alert" />
        <div className="body" style={{ fontSize: 12.5 }}>
          Copy the token and the document before closing. Generating a token replaces the previous one; nodes enrolled with
          it must enroll again.
        </div>
      </div>
      <div className="field">
        <div className="row">
          <label>Token</label>
          <span className="spacer" />
          <CopyButton text={minted.token} />
        </div>
        <div className="codeblock">
          <pre>{minted.token}</pre>
        </div>
      </div>
      <div className="form-cols">
        <div className="field">
          <label>Image</label>
          <div className="input input-mono" style={{ userSelect: "all" }}>
            {minted.image}
          </div>
        </div>
        <div className="field">
          <label>Server binary</label>
          <div className="input input-mono" style={{ userSelect: "all" }}>
            {minted.binary}
          </div>
        </div>
      </div>
      <div className="field">
        <div className="row">
          <label>cloud-init document</label>
          <span className="spacer" />
          <CopyButton text={minted.cloud_init} label="Copy document" />
        </div>
        <div className="codeblock" style={{ maxHeight: 240 }}>
          <pre>{minted.cloud_init}</pre>
        </div>
        <span className="help">
          Contains the node id, plane URL and token. Provide it as user-data to a trusted host.
        </span>
      </div>
      <div className="card" style={{ boxShadow: "inset 0 0 0 1px var(--hairline)" }}>
        <div className="card-body" style={{ padding: "12px 14px" }}>
          <div className="steps">
            <div className="step-row">
              <span className="n">1</span>
              <div className="t">
                Alpine with cloud-init: provide the document as <strong>user-data</strong>. Open inbound TCP 80 / 443 and UDP
                443. ssh is disabled after first boot.
              </div>
            </div>
            <div className="step-row">
              <span className="n">2</span>
              <div className="t">
                Any Docker host: run the enroll command from the document. The token is passed on stdin.
              </div>
            </div>
            <div className="step-row">
              <span className="n">3</span>
              <div className="t">
                Open the node's Overview and confirm it reports <strong>Health ok</strong>.
              </div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
