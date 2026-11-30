/**
 * Shared control class strings.
 *
 * WHY a module instead of inlining at every call site: the control
 * treatments are one decision, so a change touches one file rather than
 * twenty. The classes themselves live in index.css.
 */

export const inputClass = "vela-field__input";

export const selectClass = "vela-field__input vela-field__select";

export const primaryButton = "vela-btn vela-btn--filled";

export const secondaryButton = "vela-btn vela-btn--outlined";
