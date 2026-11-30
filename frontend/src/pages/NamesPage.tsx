/**
 * Naming: the fleet-wide link-name template and every combination it names.
 *
 * WHY one page for both: a name is derived, so the template is only meaningful
 * next to the combinations it produces. The table shows the server-rendered
 * name for each (inbound view, exit) pair — the same bytes a client sees — and
 * lets the admin override one combination when the format cannot express it.
 *
 * WHY the link-name preview is a server-rendered combination: the renderer
 * lives on the plane, and a second implementation in the SPA would drift.
 * The page uses the first rendered combination as its sample; the title
 * preview is the literal field substitution the server performs with the
 * two documented fields. Every save returns the whole view again, so what
 * is on screen is always what the server would emit.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { getNaming, saveLinkNameOverride, saveNaming } from "../api";
import EmptyState from "../components/EmptyState";
import ErrorNote from "../components/ErrorNote";
import Field from "../components/Field";
import Icon from "../components/icons";
import { inputClass } from "../components/styles";
import type { NamingCombination, NamingOut } from "../types";

/** WHAT: one combination's identity as a React key and edit-map key. */
function combinationKey(combination: NamingCombination): string {
  return [
    combination.inbound_id,
    combination.link_id,
    combination.outbound_id,
  ].join("\u0000");
}

export default function NamesPage() {
  const [naming, setNaming] = useState<NamingOut | null>(null);
  const [template, setTemplate] = useState("");
  const [titleTemplate, setTitleTemplate] = useState("");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingRow, setSavingRow] = useState<string | null>(null);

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
    setEdits({});
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveTemplate = async (patch: {
    link_name_template?: string;
    subscription_title_template?: string;
  }) => {
    setBusy(true);
    setNotice(null);
    const result = await saveNaming(patch);
    setBusy(false);
    if (result.error || !result.data) {
      setError(result.error ?? "save failed");
      return;
    }
    setError(null);
    setNaming(result.data);
    setTemplate(result.data.templates.link_name_template);
    setTitleTemplate(result.data.templates.subscription_title_template);
    setNotice("Saved.");
  };

  const saveOverride = async (
    nodeId: string,
    combination: NamingCombination,
    label: string | null,
  ) => {
    const key = combinationKey(combination);
    setSavingRow(key);
    setNotice(null);
    const result = await saveLinkNameOverride({
      node_id: nodeId,
      inbound_id: combination.inbound_id,
      link_id: combination.link_id,
      outbound_id: combination.outbound_id,
      label,
    });
    setSavingRow(null);
    if (result.error || !result.data) {
      setError(result.error ?? "save failed");
      return;
    }
    setError(null);
    setNaming(result.data);
    setEdits((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setNotice(label === null ? "Override cleared." : "Override saved.");
  };

  const total = useMemo(
    () =>
      (naming?.nodes ?? []).reduce(
        (sum, node) => sum + node.combinations.length,
        0,
      ),
    [naming],
  );

  /** WHAT: one server-rendered name, so the preview never re-implements the
   * renderer that produces it. */
  const sampleName = useMemo(
    () => naming?.nodes.flatMap((node) => node.combinations)[0]?.name ?? null,
    [naming],
  );

  /** WHAT: the title template with the two documented fields filled with a
   * sample identity; empty sends no title at all. */
  const titlePreview =
    titleTemplate.trim() === ""
      ? null
      : titleTemplate
          .replaceAll("{username}", "alice")
          .replaceAll("{status}", "active");

  if (naming === null) {
    return (
      <div className="page-body">
        {error ? <ErrorNote>{error}</ErrorNote> : <EmptyState>Loading names…</EmptyState>}
      </div>
    );
  }

  return (
    <>
      <div className="vela-pagehead">
        <div className="vela-pagehead__text">
          <h1 className="vela-pagehead__title">Names</h1>
          <p className="vela-pagehead__desc">
            How generated links and subscriptions are named. Changing a name
            only changes what clients import; no node re-renders.
          </p>
        </div>
        <div className="vela-pagehead__actions">
          <button
            type="button"
            className="vela-btn vela-btn--outlined"
            onClick={() => void load()}
          >
            <Icon name="refresh-cw" />
            Refresh
          </button>
        </div>
      </div>

      <div className="page-body">
        {error && <ErrorNote>{error}</ErrorNote>}
        {notice && <p className="vela-body-small vela-muted">{notice}</p>}

        <section className="vela-section">
          <div className="vela-section__head">
            <h2 className="vela-section__title">Naming</h2>
            <p className="vela-section__hint">
              Link names and subscription titles.
            </p>
          </div>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <div className="vela-card flex min-w-0 flex-col">
              <div className="vela-card__head">
                <h3 className="vela-card__title">Link name</h3>
                <span className="vela-card__meta">
                  Preview{" "}
                  <span className="vela-mono">{sampleName ?? "—"}</span>
                </span>
              </div>
              <div className="vela-card__body flex flex-1 flex-col gap-4">
                <Field label="Format">
                  <input
                    className={`${inputClass} vela-field__input--mono`}
                    placeholder=" "
                    value={template}
                    spellCheck={false}
                    onChange={(event) => setTemplate(event.target.value)}
                    aria-label="Link name format"
                  />
                </Field>
                <div className="mt-2 flex flex-wrap items-center gap-2 pl-4">
                  <span className="vela-body-small vela-muted">
                    Available fields:
                  </span>
                  <div className="vela-chipset">
                    {naming.fields.link_name.map((field) => (
                      <span key={field} className="vela-chip vela-mono">
                        {`{${field}}`}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="vela-card__foot">
                <button
                  type="button"
                  className="vela-btn vela-btn--text"
                  disabled={busy}
                  onClick={() => setTemplate(naming.defaults.link_name_template)}
                >
                  <Icon name="rotate-ccw" />
                  Use default
                </button>
                <button
                  type="button"
                  className="vela-btn vela-btn--filled"
                  disabled={busy}
                  onClick={() =>
                    void saveTemplate({ link_name_template: template })
                  }
                >
                  {busy ? "Saving…" : "Save"}
                </button>
              </div>
            </div>

            <div className="vela-card flex min-w-0 flex-col">
              <div className="vela-card__head">
                <h3 className="vela-card__title">Subscription title</h3>
                <span className="vela-card__meta">
                  Preview{" "}
                  <span className="vela-mono">{titlePreview ?? "—"}</span>
                </span>
              </div>
              <div className="vela-card__body flex flex-1 flex-col gap-4">
                <Field label="Format">
                  <input
                    className={`${inputClass} vela-field__input--mono`}
                    placeholder=" "
                    value={titleTemplate}
                    spellCheck={false}
                    onChange={(event) => setTitleTemplate(event.target.value)}
                    aria-label="Subscription title format"
                  />
                </Field>
                <div className="mt-2 flex flex-wrap items-center gap-2 pl-4">
                  <span className="vela-body-small vela-muted">
                    Available fields:
                  </span>
                  <div className="vela-chipset">
                    {naming.fields.subscription_title.map((field) => (
                      <span key={field} className="vela-chip vela-mono">
                        {`{${field}}`}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <div className="vela-card__foot">
                <button
                  type="button"
                  className="vela-btn vela-btn--text"
                  disabled={busy}
                  onClick={() =>
                    setTitleTemplate(
                      naming.defaults.subscription_title_template,
                    )
                  }
                >
                  <Icon name="rotate-ccw" />
                  Clear
                </button>
                <button
                  type="button"
                  className="vela-btn vela-btn--filled"
                  disabled={busy}
                  onClick={() =>
                    void saveTemplate({
                      subscription_title_template: titleTemplate,
                    })
                  }
                >
                  {busy ? "Saving…" : "Save"}
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="vela-section">
          <div className="vela-section__head">
            <h2 className="vela-section__title">Combinations</h2>
            <p className="vela-section__hint">
              {total} combination{total === 1 ? "" : "s"} across{" "}
              {naming.nodes.length} node{naming.nodes.length === 1 ? "" : "s"}.
              An override wins over the format for that one link.
            </p>
          </div>
          {naming.nodes.length === 0 ? (
            <EmptyState>No nodes yet — add one first.</EmptyState>
          ) : (
            naming.nodes.map((node, index) => (
              <div key={node.id} className="vela-card overflow-hidden">
                <div className="vela-card__head">
                  <h3 className="vela-card__title">
                    {node.label}{" "}
                    <span className="vela-mono vela-muted">{node.id}</span>
                  </h3>
                </div>
                {node.combinations.length === 0 ? (
                  <div className="vela-card__body">
                    <p className="vela-body-small vela-muted">
                      {node.has_config
                        ? "This config declares no inbound/outbound pair."
                        : "This node has no config yet."}
                    </p>
                  </div>
                ) : (
                  <div className="vela-card__body vela-card__body--flush">
                    <div className="vela-tablewrap">
                      <table className="vela-table vela-table--fixed table-fixed">
                        <caption className="sr-only">
                          {`Generated link names for ${node.id} and their per-link overrides`}
                        </caption>
                        <thead>
                          <tr>
                            <th scope="col" className="vela-table__first w-[17%]">
                              Inbound
                            </th>
                            <th scope="col" className="w-[11%]">
                              View
                            </th>
                            <th scope="col" className="w-[13%]">
                              Exit
                            </th>
                            <th scope="col" className="w-[26%]">
                              Name
                            </th>
                            <th scope="col" className="w-[19%]">
                              Override
                            </th>
                            <th
                              scope="col"
                              className="vela-cell--actions w-[14%]"
                            >
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {node.combinations.map((combination) => (
                            <CombinationRow
                              key={combinationKey(combination)}
                              combination={combination}
                              value={
                                edits[combinationKey(combination)] ??
                                (combination.override ?? "")
                              }
                              saving={savingRow === combinationKey(combination)}
                              onChange={(value) =>
                                setEdits((current) => ({
                                  ...current,
                                  [combinationKey(combination)]: value,
                                }))
                              }
                              onSave={(label) =>
                                void saveOverride(node.id, combination, label)
                              }
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {index === 0 && (
                      <p className="vela-card__note">
                        A link name is what the client shows; the URI itself is
                        unchanged.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      </div>
    </>
  );
}

/** WHAT: one combination: its rendered name, its override, and the actions. */
function CombinationRow({
  combination,
  value,
  saving,
  onChange,
  onSave,
}: {
  combination: NamingCombination;
  value: string;
  saving: boolean;
  onChange: (value: string) => void;
  onSave: (label: string | null) => void;
}) {
  const dirty = value.trim() !== (combination.override ?? "");
  return (
    <tr>
      <td className="vela-table__first">
        <div className="vela-stack">
          <span className="block max-w-full truncate">
            {combination.inbound_label}
          </span>
          <span className="vela-mono vela-muted block max-w-full truncate">
            {combination.inbound_tag}
          </span>
        </div>
      </td>
      <td>
        {combination.link_id === "" ? (
          <span className="vela-badge vela-badge--outline">default</span>
        ) : (
          <span className="vela-badge vela-badge--outline">
            {combination.link_label ?? combination.link_id}
          </span>
        )}
      </td>
      <td>
        <div className="vela-stack">
          <span className="block max-w-full truncate">
            {combination.outbound_label}
          </span>
          <span className="vela-mono vela-muted block max-w-full truncate">
            {combination.outbound_tag}
          </span>
        </div>
      </td>
      <td>
        <span
          className="vela-mono block max-w-full truncate"
          title={combination.name}
        >
          {combination.name}
        </span>
      </td>
      <td>
        <input
          className={`${inputClass} vela-field__input--mono min-w-0`}
          value={value}
          placeholder="Override"
          aria-label={`Override for ${combination.name}`}
          onChange={(event) => onChange(event.target.value)}
        />
      </td>
      <td className="vela-cell--actions">
        <div className="flex flex-nowrap items-center justify-end gap-1">
          <button
            type="button"
            className="vela-btn vela-btn--text vela-btn--sm"
            disabled={saving || !dirty}
            onClick={() => onSave(value.trim() === "" ? null : value.trim())}
          >
            {saving ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            className="vela-btn vela-btn--text vela-btn--sm"
            disabled={saving || combination.override === null}
            onClick={() => onSave(null)}
          >
            Reset
          </button>
        </div>
      </td>
    </tr>
  );
}
