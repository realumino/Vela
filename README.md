# Vela

[English](README.md) · [简体中文](README.zh-CN.md) · [فارسی](README.fa.md) · [Русский](README.ru.md) · [조선어](README.ko.md) · [Türkmençe](README.tk.md)

Vela is a self-hosted traffic-forwarding management plane on Cloudflare Workers. This is the English edition of the operator manual.

## Screenshots

![Overview](docs/images/admin-overview.png)

*Overview: every node's state as of its last heartbeat.*

![Node detail](docs/images/admin-node.png)

*Node detail: convergence, the decoy, and the certificates the node serves.*

![Certificates](docs/images/admin-certificates.png)

*Certificates: Let's Encrypt domains, production and staging.*

## 1. What Vela is

Vela is a self-hosted traffic-forwarding management plane. The control plane
runs on Cloudflare Workers; the admin SPA is served under `/admin`; each node
runs `vela-server`, a container image from
[LessV-Node](https://github.com/realumino/vela-server). Nodes pull their desired
configuration and certificates from the plane. The plane never connects to a
node.

```
Browser ── /admin ─────────────► Worker (Hono + static SPA)
                                  │  /api/admin/*  ← admin key
                                  │  /api/node/*   ← node token
                                  │  /sub/{token}  ← subscription token
                                  ▼
                                 D1 (state + certificates) · Workflow (ACME)

User ── /sub/{token} ──► subscription ──► links (rendered from D1)

Node ── traffic-forwarding engine (REALITY :443) ──► vela-server (image)
        ▲ nginx decoy (Unix socket) │
        └── certificate files ◄── GET /api/node/certs ◄── ACME (DNS-01)
```

Only one node topology is supported: the traffic-forwarding engine's REALITY
listens on 443 with `dest` pointed at the local Unix socket
`/dev/shm/lessv-decoy.sock`; nginx serves the decoy site on that socket only
and redirects port 80 to HTTPS.
Certificates belong to nginx; the traffic-forwarding engine holds none. Port
443 always belongs to the traffic-forwarding engine—never make nginx listen
on 443.

## 2. Prerequisites

| Item | Requirement |
|---|---|
| Cloudflare | A zone on the account; Workers, D1, Workflows available |
| Local machine | Node.js 22 LTS+, npm |
| Plane hostname | e.g. `cp.example.com`, proxied by Cloudflare (Custom Domain) |
| Node hostname | e.g. `node1.example.com`, **DNS only** (grey cloud), pointing at the node IP |
| Node host | Any Linux with Docker and its compose plugin, root, TCP 80 and 443 plus UDP 443 free |
| Egress | The node can reach 80/443: its container registry, and the plane over HTTPS |
| Backups | `KEY_SECRET`, `.env.production`, a D1 backup, and the node tokens |

The host runs one container and pulls one image. Xray, nginx and the
post-quantum TLS library are inside that image, so the host's distribution and
its OpenSSL version do not matter: the decoy only offers
`X25519MLKEM768:X25519`, with **no classical fallback**, and an image that
cannot do it fails the apply instead of quietly downgrading.

Recommended order: deploy the Worker, enable Cloudflare Access if wanted, then
add nodes.

## 3. Deploying the Cloudflare Worker

### 3.1 Get the code and install dependencies

```bash
git clone https://gitee.com/realumino/lessv.git
cd lessv
npm install
npm --prefix frontend install
```

### 3.2 Create the local wrangler config

```bash
cp wrangler.example.jsonc wrangler.jsonc
```

Edit the `routes` entry in `wrangler.jsonc` to your plane hostname:

```jsonc
"routes": [{ "pattern": "cp.example.com", "custom_domain": true }],
```

The template already binds D1, the Workflow, the daily cron, and the SPA
assets. Keep `workers_dev: false` and `preview_urls: false`: the plane must
have exactly one public hostname, otherwise Cloudflare Access can be
bypassed. `wrangler.jsonc` contains the real hostname and the D1 id written
back after the first deploy, so it is gitignored.

### 3.3 Generate the sealing secret

```bash
node -e "console.log('KEY_SECRET=' + require('node:crypto').randomBytes(32).toString('base64'))"
```

Write it into `.env.production` (never commit it):

```dotenv
KEY_SECRET=<base64-of-32-random-bytes>
```

```bash
chmod 600 .env.production
```

- `KEY_SECRET` is the AES-256-GCM key that seals stored REALITY private keys,
  certificate private keys, and ACME account keys. **It cannot be rotated**:
  rotating it makes every stored key unreadable. Generate once and back it up
  offline. It is the only deploy-time secret this release has left.
- Admin identities are rows, not secrets: mint the first key **after the first
  deploy** with `node scripts/admin_key.mjs create --label operator-<yyyy-mm>
  --out .env.admin` (`--out` prints the path and writes the token to a 0600
  file; without it the token is shown once in the terminal). Every later key
  is minted and disabled in the panel (Users → Admin keys). Each one is
  root-equivalent, and with every key disabled that script is the only way
  back in.
- Use `.dev.vars` for local development and `.env.production` for production;
  never reuse the same values.

### 3.4 Create the DNS API token

Cloudflare dashboard → My Profile → API Tokens → Create Token → Custom token:

- Permissions: `Zone → DNS → Edit`, `Zone → Zone → Read`
- Zone Resources: Include → Specific zone → the zone that will hold the
  certificate names

Keep the token somewhere safe. After the first deploy, open **Certificates →
DNS credentials** in the panel and paste it: **Verify** (expect the zone count)
→ **Save** → **Enable**. The Worker uses the enabled rows and nothing else — a
plane with no enabled credential fails every issuance with
`no DNS credential configured`. Enable one credential per Cloudflare account;
each certificate domain is served by an enabled credential that can read its
zone. The token creates and cleans `_acme-challenge` TXT records and lists
zones; it is not the `wrangler login` credential.

### 3.5 Deploy

```bash
npm run deploy -- --secrets-file .env.production
```

`npm run deploy` runs: build the SPA → `wrangler deploy` (first deploy
auto-creates D1 and writes back its id, and attaches the Custom Domain) →
apply remote D1 migrations → require `https://<plane-host>/api/health` to
answer 200. The first deploy can only receive its secrets through
`--secrets-file`, because `wrangler secret put` cannot address a Worker that
does not exist yet.

### 3.6 Verify

```bash
curl -fsS https://cp.example.com/api/health
# {"status":"ok"}

npx wrangler deployments list
npx wrangler workflows list
```

Open `https://cp.example.com/admin` and paste the admin key minted in 3.3 (or
any key from Users → Admin keys). The page loading only proves the SPA is
served; listing nodes proves D1 and the admin API work.

### 3.7 Upgrade, rollback, and secret changes

```bash
git pull
npm install
npm --prefix frontend install
npm run deploy -- --secrets-file .env.production
```

- Code rollback: `npx wrangler rollback`. It does not roll back D1; migrations
  must remain forward-compatible.
- Change a secret later: `npx wrangler secret put <NAME>` — but the only name
  left is `KEY_SECRET`, which is never rotated.
- Adding or removing an administrator is a key mint or disable in the panel (or
  `node scripts/admin_key.mjs`), and DNS credentials are rows saved and enabled
  in **Certificates → DNS credentials** — no deploy, no touching every browser
  and script. With no working key the panel cannot be opened at all;
  `node scripts/admin_key.mjs create` is the way back in.
- Local build check: `npm run deploy -- --dry-run` (no cloud).

## 4. Cloudflare Access (recommended)

Cloudflare Access adds an identity layer at the Cloudflare edge. It is **not**
a replacement for the admin key: the Worker still requires the Bearer key;
Access only keeps unauthenticated requests away from the Worker. Deploy the
Worker **first**, then enable Access, because the deploy script and cloud-init
both need `/api/health`.

### 4.1 What to protect and what not to

| Path | Behind Access? | Why |
|---|---|---|
| `/admin*` | **Yes** | Admin SPA and static assets; only humans log in |
| `/api/admin*` | **Yes** | Admin API; browsers use the Access session, scripts use a service token |
| `/api/node/*` | **No** | The node server sends only its Bearer token and cannot do Access; protecting it disconnects every node |
| `/sub/*` | **No** | Subscription clients (v2rayN, Clash, Shadowrocket, etc.) cannot do Access; protecting it breaks every subscription |
| `/api/health` | **No** | The deploy script and cloud-init use it to check reachability; it returns a constant |
| Node hostname `:443` | **Not applicable** | The node A record is DNS only; traffic does not go through Cloudflare. The node firewall opens only TCP 80/443, UDP 443, and ICMP echo |

If Access blocks `/api/health`, the final probe in `npm run deploy` and the cloud-init wait loop both fail; keep it public.

The setup below uses one whole-host application for the admin surface and Bypass applications for the three public paths; the table is the effective result.

The rule: **protect the admin surface only**. The node, subscription, and
health surfaces stay public; each has its own credential (node token,
subscription token, or none).

### 4.2 Create one whole-host Access application

Do not create separate Access applications for `/admin` and `/api/admin`: two
applications issue two application tokens, and the SPA's API calls can be
challenged again. Create one application covering the whole hostname so both
share one Access session.

Zero Trust → Access controls → Applications → Create new application →
**Self-hosted and private** → Add public hostname:

- Domain: `cp.example.com`
- Path: **empty** (protect the whole hostname; the application URL is
  `https://cp.example.com`)
- Session Duration: for example 24 hours
- Identity providers: One-time PIN (default) or your SSO
- Policy: Action `Allow`, Include `Emails` → your address

Add the Service Auth policy from step 4.4 to this application.

### 4.3 Create Bypass applications for public paths

For each path that must stay public, create another Self-hosted and private
application with the same Domain, the path below, and a policy of Action
`Bypass`, Include `Everyone`.

| Path | Application URL |
|---|---|
| `sub/*` | `https://cp.example.com/sub/*` |
| `api/node/*` | `https://cp.example.com/api/node/*` |
| `api/health` | `https://cp.example.com/api/health` |

More specific paths win over the whole-host application; `Bypass` means the
path requires no login. Do not add `Allow` policies to the Bypass
applications, and do not create Bypass applications for `/admin` or
`/api/admin`. If the `/api/health` bypass is missing, the deploy probe and
cloud-init both fail.

### 4.4 Create a service token for scripts

Zero Trust → Access controls → Service credentials → Service tokens → Create:

1. Name it (for example `vela-ops`) and copy the **Client ID** and **Client
   Secret** (the secret is shown once).
2. Return to the **whole-host application** (not a Bypass application) and add
   a policy: Action `Service Auth`, Include `Service Token` → the token you
   just created.
3. Scripts send both the Access headers and the Worker Bearer:

```bash
export CF_ACCESS_CLIENT_ID='<client-id>'
export CF_ACCESS_CLIENT_SECRET='<client-secret>'
ADMIN_KEY=$(grep '^ADMIN_KEY=' .env.admin | cut -d= -f2-)

curl -sS \
  -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" \
  -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  https://cp.example.com/api/admin/nodes
```

Browsers do not add these headers manually; the Access cookie does it. A
service token is a long-lived credential: keep it in a password manager or a
0600 file, never in the repository, shell history, or logs. Rotate it in
Access if it leaks.

### 4.5 Verify the Access boundary

```bash
# Must be 200, not an Access login redirect
curl -i https://cp.example.com/api/health

# Must return subscription content (or an empty 200), not Access
curl -i https://cp.example.com/sub/<token>

# Must return the Worker's 401 JSON, not the Access login page
curl -i -X POST https://cp.example.com/api/node/enroll

# Admin API: the admin key alone is stopped by Access; both credentials are 200
curl -i -H "Authorization: Bearer $ADMIN_KEY" https://cp.example.com/api/admin/nodes
```

Caveats:

- Access applies only at the Cloudflare edge; `npm run dev` on local port 8787
  is unprotected.
- If a `workers.dev` hostname, a preview URL, or another route exists, Access
  can be bypassed. The template disables them; do not turn them on.
- Access does not replace the admin key; they are independent gates.
- Use `Bypass` only for the three public paths (`/sub/*`, `/api/node/*`,
  `/api/health`); never add Bypass for `/admin` or `/api/admin`—that would
  expose the admin surface.
- The node host does not pass through Cloudflare, so Access cannot protect it.
  Node security is a minimal firewall (TCP 80/443, UDP 443, ICMP echo),
  no password SSH, and a weekly host-package update.

## 5. Adding a node

### 5.1 Create the node row and token

Panel: **Nodes → Add node**. The id must be 1–32 lowercase letters or digits
(for example `node1`); the label is free text. After creating it, edit the
node's **Domain** to `node1.example.com` and save—this domain feeds REALITY
`serverNames` and every share link.

On the node page, **Re-generate token** (also for the first token) → confirm →
copy the token from the dialog. The plane stores only its hash and shows the
plaintext once. Closing the dialog loses it; generate a new one (the old token
stops working immediately).

API equivalent:

```bash
ADMIN_KEY=$(grep '^ADMIN_KEY=' .env.admin | cut -d= -f2-)
CP=https://cp.example.com

curl -sS -H "Authorization: Bearer $ADMIN_KEY" -H 'Content-Type: application/json' \
  -d '{"id":"node1","label":"First node","address":"node1.example.com"}' \
  $CP/api/admin/nodes

curl -sS -X POST -H "Authorization: Bearer $ADMIN_KEY" \
  $CP/api/admin/nodes/node1/token
```

Create DNS first: an A record for `node1.example.com` pointing at the node IP,
**DNS only** (grey cloud). REALITY and nginx both require direct 443; a
proxied record breaks the tunnel.

### 5.2 Pull the image and start the container

The host needs Docker with the compose plugin, and the image. Everything else
runs inside it.

```bash
ssh root@203.0.113.10

IMAGE=ghcr.io/example/vela-server:latest
BINARY=/usr/local/bin/vela-server

docker pull "$IMAGE"
cat > /etc/vela/compose.yaml <<'COMPOSE'
services:
  vela-server:
    image: "${IMAGE}"
    container_name: vela-server
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443/tcp"
      - "443:443/udp"
    stop_grace_period: 90s
    security_opt:
      - no-new-privileges:true
    ulimits:
      nofile:
        soft: 1048576
        hard: 1048576
    volumes:
      - vela-etc:/etc/vela
      - vela-state:/var/lib/vela

volumes:
  vela-etc:
  vela-state:
COMPOSE

# one-shot enrollment: the token arrives on stdin, never in an argument list
printf '%s\n' '<paste node token>' | docker run --rm -i \
  --entrypoint "$BINARY" -v vela-etc:/etc/vela "$IMAGE" \
  enroll --cp https://cp.example.com --node node1 \
  --nginx-conf-path /etc/nginx/http.d/vela-decoy.conf

docker compose -f /etc/vela/compose.yaml up -d
```

80/tcp, 443/tcp and 443/udp are published and nothing else needs exposing.
`vela-etc` holds the identity and the certificate tree; `vela-state` holds the
state file, the live config and geodata. Losing `vela-etc` means re-enrolling;
losing `vela-state` costs one reconcile. Logs:

```bash
docker compose -f /etc/vela/compose.yaml ps
docker compose -f /etc/vela/compose.yaml logs -n 50
```

Upgrade: change the tag in the compose file and run `docker compose up -d`,
or run a watchtower-style updater that does it. The image carries Xray, nginx
and the server, so an upgrade replaces all three; a hand-edited file inside a
container disappears on the next recreate, by design. Geodata is still
refreshed from the panel (**Maintenance → Refresh Geodata**).

### 5.3 Option B: cloud-init

The plane writes the cloud-config for you: it is a one-shot document for an
Alpine 3.22+ / OpenRC image that runs cloud-init, and it needs no edits. It
raises BBR and fd limits, installs Docker and nftables (TCP 80/443, UDP 443,
ICMP echo only), disables and removes sshd, writes the compose file, enrolls
once, and starts the service. Host packages are patched weekly by a job the
document installs; the node image changes only through the plane. After first
boot the node has no SSH; manage it from the panel. Treat a broken node as
immutable: destroy and rebuild.

Steps:

1. Create the node, Domain and DNS as in 5.1.
2. Mint the token (5.1). The dialog shows the finished cloud-config beside the
token — the node id, the control-plane URL, the image and the entrypoint are
already filled in, and the token appears there only once. Copy it.
3. Create an Alpine 3.22+ instance at the VPS provider and pass the file as
   **user-data**. Allow inbound TCP 80/443, UDP 443 and ICMP echo in the
   provider firewall (22 is not needed; the template disables sshd).
4. Wait for first boot. Success is the panel showing `Health: healthy` and
   `Applied` catching up with `Desired`. If it fails, read
   `/var/log/cloud-init-output.log` through the provider console.
5. Do not repair a failed first boot in place: destroy the instance and
   recreate it with a new node id and token. cloud-init runs once.

Security note: the token is in user-data, and the provider's metadata keeps
it. The template deletes `/root/vela.env` and the bootstrap files on the host,
but cannot delete the provider-side record. Use it only on a provider you
trust; revoke by deleting the plane node row (the token stops working
immediately). Never commit rendered user-data.

The template is Alpine/OpenRC-specific. On any other distribution install
Docker yourself and follow 5.2; do not put OpenRC scripts on a systemd host.

### 5.4 Write the first traffic-forwarding engine configuration

Node page → **Configuration**:

1. Paste your JSON into the **Authored** editor, or click **Write base config**
   to start with `inbounds: []`, one `BLOCK` blackhole outbound, and empty
   routing. If the editor already contains text, **Base config…** asks for
   confirmation before replacing it.
2. To add a REALITY inbound, select **Apply preset** on its preset card, then
   **Build preview** and **Merge into editor**. A preset can also start from
   an empty editor. The REALITY preset uses the node Domain and decoy socket
   to set these defaults.
   - listen on 443;
   - `dest=/dev/shm/lessv-decoy.sock`;
   - `serverNames=[node1.example.com]`;
   - a random 8-hex-digit `shortId`;
   - vision flow control;
   - `privateKey` empty; the plane generates and injects it at render time, so
     the private key never appears in the frontend.
3. Review the merged JSON and press **Save config**. A preset never saves by
   itself. The catalog also includes a WARP outbound and geodata block rules
   (`geoip:`/`geosite:`); they are merged into the editor and need an explicit
   save too.

Within about 60 seconds, `GET /api/admin/nodes/node1/sync` (or the node page)
should show `applied_hash == desired_hash` and `health=ok`. An invalid config
keeps the previous working config and writes the error to `last_error`, which
the panel displays.

For extra exits, add outbounds to the config (`freedom` is direct; the WARP
preset creates a masque outbound (CONNECT-IP over HTTP/3; needs Xray 26.10.21 or
newer); anything else is treated as an upstream exit), then assign
them to users. `BLOCK` is the default route for unmatched traffic and can
never be assigned to a user. Saving the config registers every inbound and
outbound in the endpoint registry; renaming a tag preserves user access,
REALITY keys, and link variants.

Do not hand-edit `/var/lib/vela/config.json` on the node. The panel is the
only source of truth; the next pull overwrites the file.

### 5.5 Issue and assign a certificate

The node hostname must be covered by `serverNames`, and the certificate must
be assigned to the node before nginx can serve it.

1. Panel **Certificates → Add domain**: choose the zone (usually resolved
   automatically), enter `node1.example.com`; enable include wildcard if
   needed. Create.
2. **Test issue**: runs the full ACME/DNS-01 flow but updates only the staging
   current pointer, never production. Use it to verify DNS and CAA without
   consuming the production limit.
3. After it succeeds, **Issue** and type the exact domain in the confirmation.
   Let's Encrypt issues at most 5 identical certificates per week per name set
   (50 per registered domain); do not retry in a loop.
4. Node page **Certificates** tab: check `node1.example.com`, choose
   **Production** (default), and **Save assignment**.
5. Wait for the pull: the panel shows `cert_synced_at` and `nginx_ok=1`. The
   node writes the certificate to `/etc/vela/certs/<domain path>/current/`,
   renders the nginx decoy config, runs `nginx -t`, and reloads nginx. The
   traffic-forwarding engine is not restarted.

Verify:

```bash
curl -I http://node1.example.com     # 301 to https
curl -I https://node1.example.com    # 200, valid certificate (no -k)
```

With staging, test clients must trust the Let's Encrypt staging root; staging
certificates are not renewed and are swept after 7 days. Production
certificates renew automatically from the daily 03:17 UTC cron, and the node
follows without a new assignment.

### 5.6 Create a user, issue a subscription, verify a client

1. **Users → Add user**: username, status, optional expiry; under **Access by
   node**, select the node and the allowed inbounds/outbounds; **Create user**.
   `BLOCK` is not offered as an exit.
2. Wait for `applied_hash == desired_hash` (next heartbeat plus apply).
3. On the user detail page, select **Copy subscription URL**. If the
   **Subscription** card has no URL yet, select **Generate subscription**
   first.

   ```
   https://cp.example.com/sub/<token>
   ```

   This URL is a bearer capability: anyone with it can fetch the
   subscription. If it leaks, press **Rotate** on the same card; the old URL
   stops working immediately.
4. Import it:
   - v2rayN / NekoBox / Shadowrocket / Hiddify: import the URL and get the
     base64 VLESS list;
   - Clash Verge / FlClash / mihomo: a user agent containing
     `clash`/`mihomo`/`stash` gets a mihomo profile; `?target=clash` forces it;
   - `?target=uri` forces the VLESS list.

   **Names → Subscription title** gives the profile a display name (for
example `Vela · {username}`; fields `{username}`, `{status}`). It travels as
a `profile-title: base64:…` header, which v2rayN and Clash Verge display;
leaving it empty sends no header and keeps the old bytes exactly.
5. Probe from the client side:

   ```bash
   curl https://api.ipify.org        # must return the node's egress IP
   curl https://node1.example.com/   # must be 200 with a valid certificate
   ```

   Inside and outside the tunnel you see the same `tlsserver` certificate:
   REALITY relays non-REALITY traffic to the nginx decoy. The browser should
   show the green "Your Connection is secure" card with the visitor's egress
   IP.

The node page **Links** tab lists the available links per endpoint; extra
variants for the same inbound (CDN front, another port, different SNI)
override only URI parameters and never enter the runtime config. A node
without a Domain generates no links.

The top-level **Names** page names every generated link from one format
(default `{node} · {subject} → {outbound}`; fields `{node}`, `{node_id}`,
`{inbound}`, `{inbound_tag}`, `{link}`, `{link_id}`, `{outbound}`,
`{outbound_tag}`, `{subject}`, `{protocol}`). A single combination can
override the format on the same page, and an override wins. Renaming only
changes the links clients import — no node re-renders.

## 6. Operations and troubleshooting

| Symptom | Check first | Fix |
|---|---|---|
| Node never appears | DNS is DNS only; published TCP 80/443 and UDP 443; egress 80/443 and the registry; token copied completely; host clock | Fix the network or mint a new token; `docker compose -f /etc/vela/compose.yaml logs -n 50` |
| Node exists but `health` is wrong | `last_error`, `applied_hash` vs `desired_hash` | Read the node log; the node validates the config before applying it |
| Saved config does not apply | JSON validity; REALITY `privateKey` left empty; `serverNames` covers the domain | Fix and save; the node keeps the previous working config |
| `nginx_ok=0` | `nginx_error` | The decoy's TLS library is inside the image; check which tag runs and rebuild |
| Certificate issuance fails | `issue_runs` phase/error; DNS token zone scope; CAA; LE rate limit | Run Test issue first; do not loop production failures |
| Node never receives a certificate | Assignment checked; environment correct; `cert_etag` stuck | Re-save the assignment; compare the manifest ETag |
| Empty subscription | User disabled/expired; no inbound/outbound access; node has no address | Fix access or status; an empty body is 200, not 404 |
| Clash connects but a browser page does not | Client supports REALITY + `support-x25519mlkem768`; chrome fingerprint | Use the generated mihomo profile; do not hand-edit the URI |
| WARP preset returns 502 | Cloudflare WARP registration API reachable | Retry; the panel never writes half a config |

Node maintenance:

- **Refresh Geodata**: downloads full `geoip.dat`/`geosite.dat` from the
  upstream rules-dat release, verifies, and restarts the traffic-forwarding
  engine. It installs once unconditionally, then every 7 days while the
  config uses `geoip:`/`geosite:`.
- The action is visible in the node header and in
  `GET /api/admin/nodes/<id>/sync` under `actions`.
- **The engine is not updated from the panel.** Xray ships inside the image;
  upgrade by replacing the image (5.2).

Deleting a node: **Delete** removes the node's token, config, user access,
endpoint registry, REALITY keys, and certificate assignment. Certificate
domains and issuance history are domain-scoped and unaffected. The machine
keeps running its last config; destroy it separately. Re-generating a token
invalidates the old one immediately; an existing node must update
`node.toml` before it can reconnect.

Backups: at minimum `KEY_SECRET`, `.env.production`, and D1 (export or
point-in-time restore in the Cloudflare dashboard). D1 holds the state and the
certificate artifacts. Without `KEY_SECRET`, the stored
REALITY/certificate/ACME private keys cannot be decrypted. Certificates can be
reissued; private keys cannot.

## 7. Security boundaries and known limitations

- Every stored admin key is root-equivalent; the CLI script is the bootstrap
  and recovery path. Cloudflare Access is an extra gate, not a
  replacement.
- `KEY_SECRET` is not rotatable. Rotating it makes every stored node key,
  certificate key, and ACME account unreadable.
- Node tokens are stored as hashes and shown once; the token file inside
  the `vela-etc` volume (`/etc/vela/node.toml`) must stay 0600.
- A subscription URL is a capability credential; leaking it hands that user's
  subscription to the holder. Rotate promptly.
- cloud-init puts the token in user-data and provider metadata; do not use an
  untrusted provider.
- `expire` only affects subscription eligibility (an expired user gets an
  empty subscription); `status=disabled` removes the user from the
  traffic-forwarding engine config.
- The Clash subscription contains only `proxies`, one `SELECT` group, and a
  `MATCH` rule. Add destination-based routing in the client.
- If a REALITY private key cannot derive a public key (for example a
  placeholder was left in the config), the link has no `pbk` and cannot
  complete the REALITY handshake.
- Deleting a node does not wipe the machine's applied config; decommission
  the host separately.
- The nginx decoy config and `index.html` are generated/managed by the
  server. Removing the marker from `index.html` makes it custom, but image
  upgrades refresh unmodified pages.
- The decoy is TLS 1.3 + `X25519MLKEM768:X25519` with no non-PQ fallback, and
  the image is the only place that is configured.
- `X-Vela-Server` is the server identity header (the older
  `X-Lessv-Node` is still accepted) and `/dev/shm/lessv-decoy.sock` is
  REALITY's `dest`: both are frozen protocol values, not product names.
- `BLOCK` must be uppercase; lowercase `block` is treated as a routable exit.
- WARP registration uses Cloudflare's app API; a failure returns 502 and never
  writes half a config. Every preset preview registers a new device, and the
  panel stores no device credentials.
- GeoIP uses the full rules-dat edition; the lite edition cannot serve
  arbitrary `geoip:` region rules.
- Staging certificates are not renewed and are swept after 7 days; a
  long-lived test node must run Test issue again.
- This manual describes protocol 3 and the `vela-server` image; check the
  server repository for the current image tags.

## 8. Further reading

- Node ↔ plane protocol: [`docs/PROTOCOL.md`](docs/PROTOCOL.md)
- Certificates, nginx, and failure handling: [`docs/OPERATIONS.md`](docs/OPERATIONS.md)
- Architecture, development, tests, releases: [`docs/dev/`](docs/dev/README.md)
