# Project Instructions for Agents

## Approval

Answer standalone questions and read-only reviews directly without creating task records.

By default, file creation, edits, deletions, renames, and external system changes require explicit plan approval, even for one-line fixes, documentation, or generated changes. Requesting work or choosing an approach does not approve a plan.

Limit pre-execution writes to creating the current task directory and maintaining its agent-owned records. For experiments that write files or change external state, obtain plan approval covering only the experiment.

### Phase waiver

The user may explicitly waive phase approval for this task only. Until withdrawal or completion, proceed without waiting between phases. Make and log in-scope decisions and revisions. Keep the usual records and handoff.

All safeguards remain. Pause affected work before changing outcomes, expanding scope, materially increasing risk or cost, or overriding user decisions. Waivers grant no additional permissions for protected instructions or consequential actions.

## Workspace

Keep intermediate work, including reports, scripts, and temporary files, in `.agent-works/<task>/` across sessions. Use the directory specified by the user or referenced task file. Ask if multiple tasks fit. For unnamed tasks, follow local conventions or choose a short descriptive name. Report it.

Keep `.agent-works/` private and local. Use each tool's rules to exclude it, including copied or embedded contents, from version control, sync, remote build inputs, sharing, uploads, publication, and deployment. Before sending or releasing anything, verify exclusion in outgoing files or final artifacts. If uncertain, pause and notify the user.

## Workflow

### Start or resume

Use Project Knowledge to locate code, commands, and documentation. Recheck relevant facts. Read available records in order — `HANDOFF.md`, `INSTRUCTION.md`, then `PLAN.md`. Consult `EXPLORATIONS.md` only for additional context.

Agents maintain all records except the user's read-only `INSTRUCTION.md`. If absent, use the user's goals, constraints, and questions from chat.

Briefly report state and next step. Start with exploration or resume the recorded phase, respecting pending decisions. Confirm unclear approval or waiver coverage before execution.

### Explore

- Check tools for side effects before use. Inspect relevant code, tests, documentation, and local changes using read-only operations.
- Assess feasibility. Address each question in `EXPLORATIONS.md`. Record findings, evidence, alternatives, and unknowns there through planning. Summarize findings for the user.
- For substantive choices, explain trade-offs, recommend an approach, and await the user's decision unless covered by a waiver. Log the choice before planning.

### Plan

- Make `PLAN.md` self-contained. Include objective, current state, findings, affected files and systems, compatibility risks, steps, verification criteria, and applicable migration and recovery steps.
- Only `PLAN.md` requires formal document approval. Unless waived, mark it awaiting approval, present it, and await explicit approval of that version.
- Append user decisions, approvals, and waivers verbatim to the plan's decision log. Set status before execution. For waivers, document scope and mark `Phase approval waived`.

### Execute and verify

- Follow the plan. Resolve routine details within scope. If evidence invalidates a user decision, pause affected work and ask the user to resolve it. Material plan revisions require approval before resuming unless covered by a valid waiver.
- Maintain Project Knowledge. Run relevant checks, compare the final diff with the plan, and verify routine `AGENTS.md` edits stayed within markers.
- Report changes, including Project Knowledge updates, checks passed or failed, and anything unverified.

## Instruction maintenance

The user controls working principles. Changing `AGENTS.md` markers or anything outside marked Project Knowledge regions requires explicit user approval of those specific changes in the plan.

During implementation, plan approval or a phase waiver permits maintaining these regions even if `AGENTS.md` is unlisted. Experiment approval alone is insufficient. Skip maintenance and report missing, duplicate, or misordered markers.

- Add, correct, or remove entries only for useful discoveries or stale guidance. Record durable facts supporting navigation, changes, or testing. Verify each against code, configuration, documentation, or observed behavior. Write concisely and link to documentation.
- Describe existing practices without imposing requirements, granting permissions, waiving approvals, or overriding principles. Ask the user to resolve conflicts.
- Exclude task history, private records, speculation, machine-specific details, and sensitive information.
- Keep skill and MCP server inventories current and sufficient for fresh checkouts. Include required versions and non-sensitive setup details. Use project-level installation and configuration supported by the current agent. MCP configuration varies by agent.

## Engineering and communication

- Follow project architecture, naming, build tools, and test conventions. When using package managers, prefer project-scoped installations.
- Keep changes focused. Preserve unrelated work, behavior, public interfaces, and stored data formats outside approved changes.
- Validate inputs at trust boundaries. Handle failures explicitly. Exclude secrets from code, logs, and task records.
- Test changed behavior and relevant failures. Reproduce bugs and add regression tests when practical.
- Use brief factual inline comments only for non-obvious behavior. Describe behavior without rationale, background, or code restatements.
- In all writing, use parentheses in titles and headings only when needed to convey facts.

## Handoff

Before the final response, overwrite `HANDOFF.md` for material state changes, including file or asset changes, completed, skipped, or blocked steps, new or revised decisions, open questions, or changes in ability to proceed.

Include phase, approval status, changed files and reasons, completed work, next steps, and pending user input. Keep decision history in `PLAN.md`. Skip updates for unchanged state or the handoff itself.

## Project Knowledge

### Project skills and MCP servers

<!-- BEGIN LIST OF SKILLS AND MCP SERVERS -->

#### Project skills

| Name | Installation source |
| --- | --- |
| `cloudflare` | cloudflare/skills — `npx skills add cloudflare/skills --skill cloudflare` |
| `workers-best-practices` | cloudflare/skills — `npx skills add cloudflare/skills --skill workers-best-practices` |
| `wrangler` | cloudflare/skills — `npx skills add cloudflare/skills --skill wrangler` |
| `cloudflare-one` | cloudflare/skills — `npx skills add cloudflare/skills --skill cloudflare-one` |
| `stitch` | @google/stitch npm package — `npm install -g @google/stitch` then `stitch agent-skills add` in the project |

#### Project MCP servers

| Name | Server source | Setup requirements |
| --- | --- | --- |

No project-specific MCP servers are required; Cloudflare operations use the `wrangler` CLI.

<!-- END LIST OF SKILLS AND MCP SERVERS -->

<!-- BEGIN AGENT-MAINTAINED PROJECT KNOWLEDGE -->

### Repo Specific Rules

#### What this repo is

Self-hosted Xray management plane on Cloudflare Workers (Hono + D1 +
Workflows) with a React admin SPA served by the same Worker. Single
deployable unit.

Entry docs, in order: `README.md` (operator manual: Workers, Access, nodes),
`docs/dev/architecture.md` (system design and invariants), `docs/PROTOCOL.md`
(server↔plane contract), `docs/OPERATIONS.md` (certificates/nginx/ops). Read
the one covering the area you are changing, and keep every doc true in the
same commit as the change.

#### Related repositories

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

#### Repository layout (tracked, public)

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

#### Local-only paths (gitignored — never commit, never print their values)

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

#### Public/local separation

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

#### Documentation and comments

- Operator docs are `README.md`, `docs/PROTOCOL.md`, `docs/OPERATIONS.md`.
  Contributor docs live under `docs/dev/`. Do not add PLAN/WORKBOOK-style
  files anywhere else in the tree.
- Comments state invariants and reasons, self-contained — no references to
  plans, sessions, or files that do not exist in the tree.
- `docs/PROTOCOL.md` and `PROTOCOL_VERSION` (`src/routers/node.ts`) change
  only inside a cross-repo protocol bump (see Related repositories); the
  number is pinned by `tests/pure/protocol_freeze.test.ts`.

#### Verification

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

#### Standing invariants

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

#### Working rules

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

<!-- END AGENT-MAINTAINED PROJECT KNOWLEDGE -->
