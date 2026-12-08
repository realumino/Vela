/**
 * The preset dialog: field collector, server-built preview, fill-in.
 *
 * WHY a generic dialog: every preset is "collect fields, ask the plane to
 * merge a fragment, review, fill the editor" — the only per-preset data is
 * the descriptor the API returns. WHY nothing is saved here: the preset
 * fills the existing editor, the admin reviews it, and the ordinary Save
 * config button performs the one write.
 *
 * WHY a build button instead of live preview: the WARP preset registers a
 * real device per build, so previews must be deliberate.
 */
import { useState } from "react";

import { buildNodePreset } from "../api";
import CopyButton from "./CopyButton";
import ErrorNote from "./ErrorNote";
import Field from "./Field";
import Icon from "./icons";
import Modal from "./Modal";
import { inputClass, primaryButton, selectClass } from "./styles";
import type { PresetBuildOut, PresetOut } from "../types";

export default function PresetDialog({
  nodeId,
  preset,
  document,
  onClose,
  onFill,
}: {
  nodeId: string;
  preset: PresetOut;
  /** The editor's current document, or null for the base skeleton. */
  document: Record<string, unknown> | null;
  onClose: () => void;
  onFill: (json: string) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({
    ...preset.defaults,
  });
  const [preview, setPreview] = useState<PresetBuildOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const build = async () => {
    setBusy(true);
    setError(null);
    const result = await buildNodePreset(nodeId, preset.id, document, values);
    setBusy(false);
    if (result.error) {
      setPreview(null);
      setError(result.error);
      return;
    }
    setPreview(result.data);
  };

  return (
    <Modal
      title={preset.label}
      description={preset.summary}
      width={560}
      onClose={onClose}
      footer={
        <>
          <span className="small-2 dim" style={{ maxWidth: 300 }}>
            The preset merges into the editor. <strong>Save config</strong> applies it.
          </span>
          <span className="spacer" />
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void build()}>
            {busy ? "Building…" : preview ? "Build again" : "Build preview"}
          </button>
          {preview && <CopyButton text={JSON.stringify(preview.config, null, 2)} label="Copy JSON" />}
          <button
            type="button"
            className={primaryButton}
            disabled={preview === null}
            onClick={() => {
              if (preview !== null) {
                onFill(JSON.stringify(preview.config, null, 2));
                onClose();
              }
            }}
          >
            Merge into editor
          </button>
        </>
      }
    >
      <div className="form-cols">
        {preset.fields.map((field) => (
          <Field key={field.name} label={field.label} hint={field.hint} htmlFor={`pf-${field.name}`}>
            {field.choices && field.choices.length > 0 ? (
              <select
                id={`pf-${field.name}`}
                className={selectClass}
                value={values[field.name] ?? ""}
                onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
              >
                {field.choices.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={`pf-${field.name}`}
                className={`${inputClass} input-mono`}
                value={values[field.name] ?? ""}
                spellCheck={false}
                onChange={(event) => setValues({ ...values, [field.name]: event.target.value })}
              />
            )}
          </Field>
        ))}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {preview && preview.warnings.length > 0 && (
        <div className="note note-warn">
          <Icon name="alert" />
          <div className="body">
            {preview.warnings.map((warning) => (
              <div key={warning}>{warning}</div>
            ))}
          </div>
        </div>
      )}
      {preview && (
        <div>
          <div className="row" style={{ marginBottom: 6 }}>
            <span className="eyebrow">Preview</span>
            <span className="spacer" />
            <span className="small-2 muted">merged document</span>
          </div>
          <div className="codeblock" style={{ maxHeight: 260 }}>
            <pre>{JSON.stringify(preview.config, null, 2)}</pre>
          </div>
        </div>
      )}
    </Modal>
  );
}
