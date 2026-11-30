# AGENTS.md

## Workspace
- `.localworkspace/` is the ONLY place for intermediate output: plans, exploration
  reports, temporary files, and scripts. Anything not meant for the Git repo goes here.
- Directly under `.localworkspace/` is one directory per mission (or milestone).
  A mission may span multiple chat sessions.
- The operator names each mission directory. If a new mission needs a directory and
  none is named, create one following the naming convention used by existing
  directories, and state the name you chose in your reply (so the operator can
  correct it without being asked first).

## Files in a mission directory
| File | Written by | When | Rule |
|---|---|---|---|
| `INSTRUCTION.md` | operator | start of mission | read-only for the LLM |
| `EXPLORATIONS.md` | LLM | phase 1 | answer every open question; mark what remains unknown. Read on demand, not at session start |
| `PLAN.md` | LLM + operator approval | after operator decision | self-contained: current state + the exploration findings the plan depends on + executable steps, so a new session need not re-explore. The ONLY file requiring operator approval; keep a decision log in it |
| `HANDOFF.md` | LLM | end of every turn | OVERWRITE, never append. Write ONLY if the state changed materially (see below); otherwise leave the file untouched. Content: current state, files/assets changed and why, done / next / blocked-on-operator |

`HANDOFF.md` is a snapshot. History belongs in `PLAN.md`.
`PLAN.md` is a living document: a locked decision can change only with the operator's
approval, recorded as a new entry in its decision log. Never silently follow a plan
you know is wrong — stop and ask.

## When `HANDOFF.md` must be rewritten
A turn = one operator message plus the LLM's reply, including all tool calls in
that reply. At the end of that reply — after the last tool call finishes — check
whether the state changed. 

Material (write):
- any file or asset created, edited, deleted, or renamed
- a PLAN step completed, skipped, or blocked
- a decision made, changed, or found to be wrong
- state moved between "waiting on operator" and "executable"
- a new blocker or open question appeared

Not material (do not write):
- answering a question, explaining, or discussing without changing state
- read-only exploration that produced no new conclusion
- restating an unchanged state
- the act of writing `HANDOFF.md` itself

When in doubt, write.

## Session start
1. Read this file (auto).
2. If the current mission directory is not already clear from context, the operator
   will reference a file inside it; treat that file's mission directory as the current
   one. If there is no reference, classify the request using the Material / Not
   material lists in "When `HANDOFF.md` must be rewritten" — one criterion, two uses:
   - **Not material** (a small question, a cheap read-only check whose answer fits
     in one message): answer directly. Skip steps 3-4, create no directory, write no
     `HANDOFF.md`.
   - **Material** (any file write, decision, or PLAN step): ask for the mission
     directory, or create one per the Workspace rule above, then continue to step 3.
3. Read, in order: `HANDOFF.md` (current state) → `INSTRUCTION.md` (bottom lines,
   boundaries, open questions) → `PLAN.md` (if it exists).
4. Report current state and next step in one short message. If `PLAN.md` already
   authorizes that step, proceed; otherwise wait for the operator.

## Pipeline per mission
1. **Explore.** First session checks feasibility and resolves the open questions in
   `INSTRUCTION.md`. Write findings to `EXPLORATIONS.md`, summarize to the operator,
   then stop and wait for a decision.
2. **Plan.** Once the operator decides, record that decision verbatim in `PLAN.md`
   and write the executable plan. If exploration already made the answer unambiguous,
   say so explicitly in the plan instead of waiting.
3. **Execute.** Follow `PLAN.md`. At the end of every turn, update `HANDOFF.md` only
   if the state changed materially (see "When `HANDOFF.md` must be rewritten").


## Restrictions
- During exploration: READ-ONLY. You may read local files and make read-only API
  calls. You may NOT create, edit, delete, rename, or run anything that changes
  existing files, or call any API with side effects, unless the operator explicitly
  asks for that specific change.
- Writing inside `.localworkspace/` is always allowed; it is not an "existing asset".

## Coding Style
- Inline comments are short and factual: state only WHAT the code does, and only
  where it isn't obvious from the code itself. No why, no background, no restating
  the line.


# Repo Specific Rules

## What this repo is

Self-hosted Xray management plane on Cloudflare Workers (Hono + D1 +
Workflows) with a React admin SPA served by the same Worker. Single
deployable unit.

Entry docs, in order: `README.md` (operator manual: Workers, Access, nodes),
`docs/dev/architecture.md` (system design and invariants), `docs/PROTOCOL.md`
(server↔plane contract), `docs/OPERATIONS.md` (certificates/nginx/ops). Read
the one covering the area you are changing, and keep every doc true in the
same commit as the change.

## Related repositories

The project is two public repositories and neither is complete without the
other:

- **LessV** (this tree) — the control plane: Worker, admin SPA, config
  rendering, certificate issuance, node provisioning. It owns the pull
  contract (`docs/PROTOCOL.md`, `PROTOCOL_VERSION` in `src/routers/node.ts`)
  and every constant the node must obey (decoy socket path, nginx config
  defaults, certificate environments, identity header).
- **[LessV-Node](https://github.com/realumino/vela-server)** — the node side:
  the `vela-server` crate and the `ghcr.io/realumino/vela-server` image (Xray,
  nginx decoy, s6-overlay). It implements that contract and does not own it;
  no node or image code lives in this tree.

Cross-repo rules:

- A wire change is one change set spanning both trees: this repo's
  `docs/PROTOCOL.md`, `PROTOCOL_VERSION` and
  `tests/pure/protocol_freeze.test.ts`, plus the node's `PROTOCOL_VERSION`
  (`src/http.rs`) and a `Cargo.toml` version bump. One commit per repository,
  same intent; a protocol bump that lands on one side only is a broken
  release. The node image's version is its UTC ship date (`YY.M.D`,
  unpadded), so the break is named by the protocol number and the release
  notes, not by the version's shape.
- This tree never builds, tests, or deploys the node image, and the node tree
  never builds or deploys this plane.

## Repository layout (tracked, public)

- `src/` — Worker: Hono routers + services; `src/cert/` is the ACME subsystem
- `frontend/` — admin SPA (React + Vite), own package.json
- `migrations/` — append-only D1 SQL; no foreign keys by convention
- `tests/` — `pure/` (hermetic unit), `cert/` (ACME against a mock CA),
  `workerd/` (integration via the Cloudflare vitest plugin), `fixtures/`
- `docs/dev/` — contributor documentation: architecture, local development,
  testing, and releases (English)
- `scripts/` — operational tools; each carries a WHAT/WHY header docstring;
  parameters are neutral placeholders (`<token-file>`, `<node-id>`) — never
  hardcode hosts, tags, token paths, IPs, or domains
- `worker-configuration.d.ts` — generated by `npm run types`, tracked;
  regenerate when bindings change

## Local-only paths (gitignored — never commit, never print their values)

- `.plans/` — operator workspace: in-progress plans, run outputs, scratch
  notes. Plans for future work live here, not in the repo root and not in
  `docs/`. A plan may reference real hosts, tokens, or run data — that is
  exactly why it stays untracked. Never copy such content into tracked
  files or commit messages. When work completes: distill permanent
  constraints into docs/comments, distill automation into `scripts/` or
  `tests/`, then discard or archive the plan locally.
- `wrangler.jsonc` — real bindings (created from `wrangler.example.jsonc`
  by the npm pre-hooks)
- `.dev.vars`, `.env.production` — real secrets (templates `*.example` are
  committed with placeholder values only)

Generated, never edit or commit: `.wrangler/`, `dist/`, `frontend/dist/`.

## Public/local separation

The remote is public. The tracked tree carries current truth only:

- No phase or stage codenames, no execution logs, no run reports, no
  acceptance evidence.
- No real infrastructure identifiers: certificate serials or fingerprints,
  hostnames, IPs, account handles, absolute local paths.
- Conclusions worth keeping are distilled into docs or code comments;
  automation worth keeping is distilled into `scripts/` or `tests/`;
  intermediate artifacts are not stored anywhere in the tree. An important
  but non-persistable thing is resolved, not warehoused: if it matters, it
  gets a durable home (repo, VCS history, release notes); if it does not,
  the thing that generates it belongs in the repo instead.

## Documentation and comments

- Operator docs are `README.md`, `docs/PROTOCOL.md`, `docs/OPERATIONS.md`.
  Contributor docs live under `docs/dev/`. Do not add PLAN/WORKBOOK-style
  files anywhere else in the tree.
- Comments state invariants and reasons, self-contained — no references to
  plans, sessions, or files that do not exist in the tree.
- `docs/PROTOCOL.md` and `PROTOCOL_VERSION` (`src/routers/node.ts`) change
  only inside a cross-repo protocol bump (see Related repositories); the
  number is pinned by `tests/pure/protocol_freeze.test.ts`.

## Verification

Baseline before declaring any work done (all green):

```bash
npm test
npm run typecheck
npm --prefix frontend test
npm --prefix frontend run build
```

- The suite is hermetic: no `.dev.vars`, no network, no real DNS. ACME in
  tests is mocked (outbound interception, see `vitest.config.ts`).
- Staging/production issuance touches real Let's Encrypt state and real
  DNS: only on explicit operator request, never in a retry loop (LE rate
  limit: 5 identical production certificates per week per name set, 50 per
  registered domain).
- Deploys go through `npm run deploy` only — never bare `wrangler deploy`
  (the prebuild swaps `frontend/dist` for stubs).
- Scripts stay cross-platform (Node stdlib, no shell assumptions) except the
  POSIX shell they render into cloud-init.

## Standing invariants

- Never commit or print credentials: `KEY_SECRET`, `LINODE_TOKEN`, panel
  admin keys, the DNS API token, node tokens, sub tokens, VLESS
  URIs/uuids. Tools may print certificate fingerprints to stdout during a
  run; they must not persist them into tracked files.
- `KEY_SECRET` is never rotated: it seals REALITY, certificate, and ACME
  account keys; rotation makes every sealed key unreadable.
- `/var/lib/vela/config.json` inside a node container is server-owned; node
  configuration changes go through the plane API, never by hand on the host.
- The image carries the server, Xray and nginx, so a node has no runtime
  dependency beyond Docker, the image and its two volumes. Worker dependencies
  stay minimal; each addition needs a concrete justification.

## Working rules

- Investigate before planning: read the code, tests, and docs the task
  touches; verify assumptions by running targeted commands. State verified
  facts, inferences, and unknowns separately.
- Prefer the simplest implementation that is rigorous, reproducible,
  readable, and sufficient. No speculative abstractions; delete dead code.
- Deliver exactly what was requested; treat the operator as technically
  competent; no unsolicited additions or tutorial-style explanations.
- One concern per commit; imperative commit messages without phase
  prefixes.
- Do not touch operator infrastructure outside this repository (unrelated
  Linode instances, DNS records, or Workers).
