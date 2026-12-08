/**
 * Naming: the fleet-wide link-name template and every combination it names.
 *
 * WHY one page for both: a name is derived, so the template is only
 * meaningful next to the combinations it produces. The table shows the
 * server-rendered name for each (inbound view, exit) pair — the same bytes
 * a client sees — and lets the admin override one combination when the
 * format cannot express it.
 *
 * WHY the names are server-rendered and never previewed locally: the
 * renderer lives on the plane, and a second implementation in the SPA
 * would drift. Every save returns the whole view again, so what is on
 * screen is always what the server would emit.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { getNaming, saveLinkNameOverride, saveNaming } from "../api";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import Modal from "../components/Modal";
import { toast } from "../lib/toast";
import { usePageTitle } from "../lib/usePageTitle";
import type { NamingCombination, NamingOut, NamingNode } from "../types";

/** WHAT: one combination's identity as a React key and edit-map key. */
function combinationKey(combination: NamingCombination): string {
  return [combination.inbound_id, combination.link_id, combination.outbound_id].join("\u0000");
}

export default function NamesPage() {
  usePageTitle("Naming");
  const [naming, setNaming] = useState<NamingOut | null>(null);
  const [template, setTemplate] = useState("");
  const [titleTemplate, setTitleTemplate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [overrideFor, setOverrideFor] = useState<{ nodeId: string; nodeLabel: string; combination: NamingCombination } | null>(null);

  const load = useCallback(async () => {
    const result = await getNaming();
    if (result.error || !result.data) {
      setError(result.error ?? "naming view unavailable");
      return;
    }
    setError(null);
    setNaming(result.data);
    setTemplate(result.data.templates.link_name_template);
    setTitleTemplate(result.data.templates.subscription_title_template);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveTemplates = async () => {
    setBusy(true);
    let last: NamingOut | null = naming;
    if (template !== (naming?.templates.link_name_template ?? "")) {
      const result = await saveNaming({ link_name_template: template });
      if (result.error || !result.data) {
        setBusy(false);
        setError(result.error ?? "save failed");
        return;
      }
      last = result.data;
    }
    if (titleTemplate !== (naming?.templates.subscription_title_template ?? "")) {
      const result = await saveNaming({ subscription_title_template: titleTemplate });
      if (result.error || !result.data) {
        setBusy(false);
        setError(result.error ?? "save failed");
        return;
      }
      last = result.data;
    }
    setBusy(false);
    setError(null);
    if (last) {
      setNaming(last);
      setTemplate(last.templates.link_name_template);
      setTitleTemplate(last.templates.subscription_title_template);
    }
    toast("ok", "Templates saved");
  };

  const saveOverride = async (nodeId: string, combination: NamingCombination, label: string | null) => {
    const result = await saveLinkNameOverride({
      node_id: nodeId,
      inbound_id: combination.inbound_id,
      link_id: combination.link_id,
      outbound_id: combination.outbound_id,
      label,
    });
    if (result.error || !result.data) {
      toast("bad", label === null ? "Override not cleared" : "Override not saved", result.error ?? undefined);
      return;
    }
    setNaming(result.data);
    toast("ok", label === null ? "Override cleared" : "Override saved");
  };

  if (naming === null) {
    return (
      <div className="view">
        {error ? <ErrorNote>{error}</ErrorNote> : null}
        <div className="skel skel-row" />
        <div className="skel skel-row" style={{ width: "86%" }} />
      </div>
    );
  }

  const linkDirty = template !== naming.templates.link_name_template;
  const titleDirty = titleTemplate !== naming.templates.subscription_title_template;

  return (
    <div className="view">
      <div className="page-head">
        <div className="grow">
          <h1 className="page-title">Naming</h1>
          <p className="page-sub">A template names every generated link. An override sets a literal name for one combination.</p>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <span className="title">Templates</span>
          <span className="sub">applies to all nodes · empty uses the built-in default</span>
        </div>
        <div className="card-body form-grid" style={{ paddingTop: 14 }}>
          <div className="form-cols">
            <TemplateField
              id="nt-link"
              label="Link name template"
              value={template}
              fields={naming.fields.link_name}
              help={
                <>
                  Click a field to insert it. <span className="mono">subject</span> is the variant label, or the inbound
                  label for the default view.
                </>
              }
              onChange={setTemplate}
            />
            <TemplateField
              id="nt-title"
              label="Subscription title template"
              value={titleTemplate}
              fields={naming.fields.subscription_title}
              placeholder="Vela · {username}"
              help={
                <>
                  Sent to clients as the <span className="mono">profile-title</span> header. Leave empty to omit the
                  header.
                </>
              }
              onChange={setTitleTemplate}
            />
          </div>
          <div className="row">
            <span className="small-2 dim mono">built-in: {naming.defaults.link_name_template || "—"}</span>
            <span className="spacer" />
            <button className="btn btn-primary" type="button" disabled={busy || (!linkDirty && !titleDirty)} onClick={() => void saveTemplates()}>
              Save templates
            </button>
          </div>
        </div>
      </div>

      <div className="eyebrow mt-24" style={{ marginBottom: 10 }}>
        Names as clients import them
      </div>
      <div className="stack">
        {naming.nodes.length === 0 ? (
          <div className="card">
            <EmptyState icon="name" title="No nodes yet" body="Names appear once a node exists." />
          </div>
        ) : (
          naming.nodes.map((node) => (
            <NodeNames key={node.id} node={node} onEdit={(combination) => setOverrideFor({ nodeId: node.id, nodeLabel: node.label, combination })} />
          ))
        )}
      </div>

      {overrideFor && (
        <OverrideDialog
          nodeId={overrideFor.nodeId}
          nodeLabel={overrideFor.nodeLabel}
          combination={overrideFor.combination}
          onClose={() => setOverrideFor(null)}
          onSaved={async (label) => {
            setOverrideFor(null);
            await saveOverride(overrideFor.nodeId, overrideFor.combination, label);
          }}
        />
      )}
    </div>
  );
}

/** One template input with click-to-insert field chips. */
function TemplateField({
  id,
  label,
  value,
  fields,
  help,
  placeholder,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  fields: string[];
  help: ReactNode;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);

  const insert = (field: string) => {
    const input = ref.current;
    if (!input) {
      onChange(`${value}{${field}}`);
      return;
    }
    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? value.length;
    const next = `${value.slice(0, start)}{${field}}${value.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + field.length + 2, start + field.length + 2);
    });
  };

  return (
    <Field label={label} htmlFor={id} hint={help}>
      <input
        id={id}
        ref={ref}
        className="input mono"
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="row wrap" style={{ gap: 5, marginTop: 2 }}>
        {fields.map((field) => (
          <button type="button" className="reg-chip editable" key={field} style={{ padding: "3px 8px" }} onClick={() => insert(field)}>
            <span className="tag mono" style={{ fontSize: 12 }}>
              {`{${field}}`}
            </span>
          </button>
        ))}
      </div>
    </Field>
  );
}

function NodeNames({
  node,
  onEdit,
}: {
  node: NamingNode;
  onEdit: (combination: NamingCombination) => void;
}) {
  return (
    <div className="card">
      <div className="card-head">
        <span className="title">{node.label}</span>
        <span className="sub mono" style={{ fontSize: 12 }}>
          {node.id}
        </span>
        {!node.has_config && <span className="pill pill-plain">no config yet</span>}
      </div>
      {node.combinations.length === 0 ? (
        <div className="card-body">
          <p className="small-2 muted">{node.has_config ? "This config declares no inbound/outbound pair." : "Names appear once the node has a config."}</p>
        </div>
      ) : (
        <div className="scroll-x">
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 150 }}>View</th>
                <th style={{ width: 220 }}>Exit</th>
                <th>Name clients import</th>
                <th className="ta-r">Override</th>
              </tr>
            </thead>
            <tbody>
              {node.combinations.map((combination) => (
                <tr key={combinationKey(combination)}>
                  <td>
                    {combination.link_id === "" ? (
                      <span className="pill pill-outline">default</span>
                    ) : (
                      <span className="pill pill-plain mono" style={{ fontSize: 12 }}>
                        {combination.link_label ?? combination.link_id}
                      </span>
                    )}
                  </td>
                  <td>
                    <span className="cell-mono" style={{ display: "block" }}>
                      {combination.outbound_tag}
                    </span>
                    <span className="cell-sub" style={{ display: "block" }}>
                      {combination.outbound_label}
                    </span>
                  </td>
                  <td>
                    <div className="row" style={{ gap: 7 }}>
                      <span className="small trunc" style={{ maxWidth: 330 }} title={combination.name}>
                        {combination.name}
                      </span>
                      {combination.override !== null && (
                        <span className="pill pill-info" style={{ fontSize: 12 }} title="Overrides the template">
                          override
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="ta-r">
                    <div className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                      <button type="button" className="copybtn" aria-label="Edit override" onClick={() => onEdit(combination)}>
                        <Icon name="edit" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** The design's override dialog: literal name over the template result. */
function OverrideDialog({
  nodeId,
  nodeLabel,
  combination,
  onClose,
  onSaved,
}: {
  nodeId: string;
  nodeLabel: string;
  combination: NamingCombination;
  onClose: () => void;
  onSaved: (label: string | null) => Promise<void>;
}) {
  const [value, setValue] = useState(combination.override ?? "");

  return (
    <Modal
      title="Name override"
      description={`${nodeLabel} · ${combination.inbound_tag} → ${combination.outbound_tag}`}
      width={470}
      onClose={onClose}
      footer={
        <>
          {combination.override !== null && (
            <button type="button" className="btn btn-ghost" onClick={() => void onSaved(null)}>
              Clear override
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void onSaved(value.trim() === "" ? null : value.trim())}>
            Save override
          </button>
        </>
      }
    >
      <Field label="Literal name" htmlFor="ov-label">
        <input
          id="ov-label"
          className="input"
          value={value}
          placeholder={combination.name}
          onChange={(event) => setValue(event.target.value)}
        />
        <span className="help">
          Replaces the template name. Leave empty to use the template: <span className="mono">{combination.name}</span>.
        </span>
      </Field>
    </Modal>
  );
}
