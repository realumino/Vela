# Frontend

The admin SPA lives in `frontend/`. It is one design system, not a collection
of pages: the shell, the primitives, and every view share the tokens in
`frontend/src/index.css`. This document is the written contract; the token
guard in `frontend/src/design.test.ts` enforces the mechanical part.

## Sources of truth

| What | Where |
|---|---|
| Color, type, spacing, radii, motion | `frontend/src/index.css` token blocks |
| Icons | `frontend/src/components/icons.tsx` (inline paths, one set) |
| Shell and navigation | `frontend/src/App.tsx` |
| Visual reference | the screenshots in `README.md` |
| This contract | `docs/dev/frontend.md` |

## Principles

- **Token-only values.** Components consume `var(--token)`. A color literal
  outside the token blocks is a defect, not a shortcut.
- **Light and dark are one design.** The dark theme is a token inversion, not
  an inverted palette. Every surface must be checked in both themes.
- **Accent is scarce.** Blue marks focus, selection, and rare emphasis. It is
  not decoration.
- **Shadow as border.** Containers use the `--shadow-*` rings; they do not
  draw CSS borders.
- **No third-party requests.** Fonts are vendored, icons are inline, and the
  app loads nothing from another origin.
- **Dense but calm.** This is an infrastructure console: information density
  is the point, but hierarchy comes from type and spacing, not boxes.
- **Accessible by default.** Every control has a visible focus ring, an
  accessible name, and a contrast-checked foreground.

## Token semantics

- Neutrals: `--bg` is the page, `--surface` is a raised panel,
  `--surface-2/3` are nested or pressed states. Text runs `--fg` (primary) to
  `--fg-5` (disabled or decorative); `--hairline` separates without weight.
- Accent: `--accent` for fills and focus, `--accent-ink` for accent-colored
  text.
- Semantic: `--ok-*`, `--warn-*`, `--danger-*`, `--info-*` always come as a
  foreground/background pair. Never mix a foreground from one pair with the
  background of another.
- Shape: `--r-s` through `--r-pill`; do not invent radii.
- Motion: `--t-fast`, `--t`, `--t-slow`, `--t-page` with `--ease`.
- Layout: `--sidebar-w` and `--content-pad` define the shell.

## Layout

The shell is a fixed sidebar plus a scrolling content column. A view starts
with `.page-head` (title, one-sentence subtitle, actions), then cards or a
table. Page titles are sentence case. Spacing inside a view comes from the
layout tokens, not ad-hoc margins.

## Components

Compose these before writing new markup: `Field`, `Modal`, `Drawer`, `Menu`,
`EmptyState`, `ErrorNote`, `CopyButton`, `ToastRoot`, `ThemeToggle`, and the
`Icon` set. A new primitive needs at least two real consumers; a one-off
belongs in the page that needs it.

## Copy

- Define what a thing is; do not define it by contrast with something else.
- Warn once, at the point of action, not on every card that leads there.
- Use concrete nouns and the operator's vocabulary. No marketing, no filler.
- Labels are sentence case and carry no trailing period; sentences do.

## Rules

Do:

- Reuse a primitive or a token before adding anything.
- Keep page-specific CSS out of the stylesheet unless the layout is genuinely
  unique.
- Check a change in light and dark, at a narrow and a wide viewport.

Do not:

- Hardcode a color, shadow, radius, or font.
- Add an icon or font dependency.
- Introduce a second spacing scale.
- Style by element selector when a component class exists.

## Changing the design

1. A token or primitive change is its own change, with before/after
   screenshots in both themes and a note on the pages it affects.
2. A page change composes existing primitives first; if it cannot, say which
   primitive is missing and why.
3. Update this document and the reference screenshots when the look changes.
4. Run the frontend checks:

```bash
npm --prefix frontend test
npm --prefix frontend run build
```
