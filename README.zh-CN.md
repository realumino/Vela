# Vela

[English](README.md) · [简体中文](README.zh-CN.md) · [فارسی](README.fa.md) · [Русский](README.ru.md) · [조선어](README.ko.md) · [Türkmençe](README.tk.md)

Vela 是一套自托管的流量转发管理面板：控制面跑在 Cloudflare Workers 上，管理端是挂在 `/admin` 的 React SPA，节点端是 [LessV-Node](https://github.com/realumino/vela-server) 提供的 `vela-server` 容器镜像。节点只从面板拉取配置与证书，面板不主动连接节点。

本文件是面向部署与运维的**使用手册**的简体中文版。开发者文档在 [`docs/dev/`](docs/dev/README.md)：架构、开发、测试、发布。

## 界面截图

![概览](docs/images/admin-overview.png)

*概览：每个节点最后心跳时的状态。*

![节点详情](docs/images/admin-node.png)

*节点详情：收敛状态、诱饵站点与节点持有的证书。*

![证书](docs/images/admin-certificates.png)

*证书：Let's Encrypt 域名，生产与预发两套。*

## 1. 它是什么

```
浏览器 ── /admin ─────────────► Worker（Hono + 静态 SPA）
                                  │  /api/admin/*  ← admin key
                                  │  /api/node/*   ← 节点 token
                                  │  /sub/{token}  ← 订阅 token
                                  ▼
                                 D1（状态与证书）· Workflow（ACME）

用户 ── /sub/{token} ──► 订阅 ──► 链接（由 D1 渲染）

节点 ── 流量转发工具内核（REALITY :443）──► vela-server（容器镜像）
        ▲ nginx 假站点（Unix socket）│
        └── 证书文件 ◄── GET /api/node/certs ◄── ACME（DNS-01）
```

只支持一种节点拓扑：流量转发工具内核的 REALITY 监听 443，`dest` 指向本机 Unix socket `/dev/shm/lessv-decoy.sock`；nginx 只在该 socket 上提供假站点，80 端口做 HTTPS 跳转；证书属于 nginx，流量转发工具内核不持有证书。节点上的 443 永远归流量转发工具内核，不要让 nginx 监听 443。

## 2. 准备

| 项目 | 要求 |
|---|---|
| Cloudflare | 一个已接入的域名（zone）；Workers、D1、Workflows 可用 |
| 本机 | Node.js 22 LTS+、npm |
| 面板域名 | 例如 `cp.example.com`，必须使用 Cloudflare Custom Domain（由 Cloudflare 托管） |
| 节点域名 | 例如 `node1.example.com`，**DNS only**（灰云），指向节点 IP |
| 节点主机 | 任何装有 Docker 及 compose 插件的 Linux，root，TCP 80/443 与 UDP 443 空闲 |
| 出站 | 节点可访问 80/443：容器镜像仓库、面板 HTTPS |
| 备份 | `KEY_SECRET`、`.env.production`、D1 备份、节点 token 的妥善保存 |

节点主机只跑一个容器、只拉一个镜像。内核、nginx 与后量子 TLS 库都在镜像里，所以宿主机用什么发行版、OpenSSL 是哪个版本都不影响：decoy 只提供 `X25519MLKEM768:X25519`，**没有经典密钥交换回退**，做不到的镜像会在 apply 时失败，而不是悄悄降级。

推荐顺序：先部署 Worker，再按需启用 Cloudflare Access，最后加节点。

## 3. 部署 Cloudflare Workers

### 3.1 取得代码并安装依赖

```bash
git clone https://gitee.com/realumino/lessv.git
cd lessv
npm install
npm --prefix frontend install
```

### 3.2 生成本地 wrangler 配置

```bash
cp wrangler.example.jsonc wrangler.jsonc
```

编辑 `wrangler.jsonc` 的 `routes`，把 `cp.example.com` 换成自己的面板域名：

```jsonc
"routes": [{ "pattern": "cp.example.com", "custom_domain": true }],
```

模板已经包含 D1、Workflow、每日 cron 和 SPA 资源绑定。保持 `workers_dev: false` 与 `preview_urls: false`：面板只应有一个公开主机名，否则 Cloudflare Access 可以被绕过。`wrangler.jsonc` 含真实域名和首次部署后写回的 D1 id，已被 gitignore。

### 3.3 生成密封密钥

```bash
node -e "console.log('KEY_SECRET=' + require('node:crypto').randomBytes(32).toString('base64'))"
```

把输出写入 `.env.production`（不要提交）：

```dotenv
KEY_SECRET=<base64-of-32-random-bytes>
```

```bash
chmod 600 .env.production
```

- `KEY_SECRET`：AES-256-GCM 密钥，密封数据库里的 REALITY 私钥、证书私钥和 ACME 账户私钥。**不可轮换**；换掉它，历史密钥全部不可读。生成一次并离线备份。它是本版本唯一剩下的部署期 secret。
- 管理员身份不是 secret，而是 D1 里的行：**首次部署之后**用
  `node scripts/admin_key.mjs create --label operator-<yyyy-mm> --out .env.admin`
  铸造第一个 key（`--out` 只打印路径，token 写进 0600 文件；不带 `--out` 时 token 只显示一次）。
  此后在面板（Users → Admin keys）铸造与停用。每个 key 都等价 root；全部 key 失效时，这个脚本是唯一的重新进入方式。
- 本地开发用 `.dev.vars`，生产用 `.env.production`，两者不要复用同一组值。

### 3.4 创建 DNS API Token

Cloudflare 控制台 → My Profile → API Tokens → Create Token → Custom token：

- Permissions：`Zone → DNS → Edit`，`Zone → Zone → Read`
- Zone Resources：Include → Specific zone → 要签发证书的 zone

首次部署后在面板 **Certificates → DNS credentials** 粘贴该 token：**Verify**（应显示 zone 数）→ **Save** → **Enable**。Worker 只使用已启用的行——没有任何已启用的行时，每次签发都会以 `no DNS credential configured` 失败。每个 Cloudflare 账户启用一个 token；每个证书域名由能读取其 zone 的已启用 token 处理。它只用于创建/清理 `_acme-challenge` TXT 和读取 zone 列表，与 `wrangler login` 的凭据是两回事。

### 3.5 部署

```bash
npm run deploy -- --secrets-file .env.production
```

`npm run deploy` 依次执行：构建 SPA → `wrangler deploy`（首次自动创建 D1 并写回 id，绑定 Custom Domain）→ 应用远程 D1 migrations → 请求 `https://<面板域名>/api/health` 必须 200。首次部署的 secret 只能通过 `--secrets-file` 提供，因为 `wrangler secret put` 不能作用于尚不存在的 Worker。

### 3.6 验证

```bash
curl -fsS https://cp.example.com/api/health
# {"status":"ok"}

npx wrangler deployments list
npx wrangler workflows list
```

浏览器打开 `https://cp.example.com/admin`，粘贴 3.3 里铸造的 admin key（也可以用在面板新造的 key）登录。页面能打开只说明 SPA 正常；还要能列出节点，才说明 D1 与 admin API 正常。

### 3.7 升级、回滚与 secret 变更

```bash
git pull
npm install
npm --prefix frontend install
npm run deploy -- --secrets-file .env.production
```

- 代码回滚：`npx wrangler rollback`。它不会回滚 D1；migrations 必须保持向前兼容。
- 部署期 secret 只剩 `KEY_SECRET`，它不轮换。
- 运行时对象不是 secret：管理员 key 在面板铸造/停用（或用
  `node scripts/admin_key.mjs`），DNS token 在 **Certificates → DNS credentials** 里保存并启用——都不需要部署，也不需要逐个更新浏览器与脚本。
  没有任何可用 key 时面板打不开，`node scripts/admin_key.mjs create` 是唯一的找回方式。
- 本地检查构建：`npm run deploy -- --dry-run`（不碰云）。

## 4. 配置 Cloudflare Access（推荐）

Cloudflare Access 在 Cloudflare 边缘增加一层身份认证。它**不是** admin key 的替代品：Worker 仍然要求 Bearer key；Access 只是让未认证请求到不了 Worker。必须**先完成 Worker 部署**，再启用 Access，因为部署脚本和 cloud-init 都要访问 `/api/health`。

### 4.1 保护什么，不保护什么

| 路径 | 是否放到 Access 后面 | 原因 |
|---|---|---|
| `/admin*` | **是** | 管理 SPA、静态资源；只有人能登录 |
| `/api/admin*` | **是** | 管理 API；浏览器用 Access 会话，脚本用 service token |
| `/api/node/*` | **否** | 节点服务只发 Bearer token，不支持 Access；保护后所有节点失联 |
| `/sub/*` | **否** | 订阅客户端（v2rayN、Clash、Shadowrocket 等）不会走 Access；保护后订阅全断 |
| `/api/health` | **否** | 部署脚本和 cloud-init 用它判断面板可达；返回值只是常量 |
| 节点域名 `:443` | **不适用** | 节点 A 记录是 DNS only，流量不经过 Cloudflare；由节点防火墙只开 TCP 80/443、UDP 443 与 ICMP echo |

`/api/health` 若被 Access 挡住，`npm run deploy` 的最终探针和 cloud-init 的等待循环都会失败；它必须保持公开。

下面的做法是：一个整站应用保护管理面，再给三个公开路径加 Bypass；上表是最终效果。

原则：**只保护管理面**。节点面、订阅面、健康检查保持公开；它们各自有自己的凭据（节点 token、订阅 token、无）。

### 4.2 创建一个整站 Access 应用

不要让 `/admin` 和 `/api/admin` 分别建两个 Access 应用：两个应用会生成两个应用令牌，SPA 调 API 时可能被要求重新认证。只建一个覆盖整个主机名的应用，让两者共享同一个 Access 会话。

Zero Trust → Access controls → Applications → Create new application → **Self-hosted and private** → Add public hostname：

- Domain：`cp.example.com`
- Path：**留空**（保护整个主机名；应用 URL 即 `https://cp.example.com`）
- Session Duration：例如 24 小时
- Identity providers：One-time PIN（默认）或自己的 SSO
- Policy：Action `Allow`，Include `Emails` → 你的邮箱

Service Auth 策略在第 4.4 步创建 service token 后加到这个应用。

### 4.3 为公开路径创建 Bypass 应用

对每个必须公开的路径，再建一个 Self-hosted and private 应用：Domain 相同，Path 填对应值，策略为 Action `Bypass`、Include `Everyone`。

| Path | 应用 URL |
|---|---|
| `sub/*` | `https://cp.example.com/sub/*` |
| `api/node/*` | `https://cp.example.com/api/node/*` |
| `api/health` | `https://cp.example.com/api/health` |

更具体的路径优先于整站应用；`Bypass` 表示这个路径不要求登录。不要在 Bypass 应用里加 `Allow` 策略，也不要给 `/admin` 或 `/api/admin` 建 Bypass。`/api/health` 的 Bypass 如果漏掉，部署探针和 cloud-init 都会失败。

### 4.4 为脚本创建 Service Token

Zero Trust → Access controls → Service credentials → Service tokens → Create：

1. 命名（例如 `vela-ops`），复制 **Client ID** 与 **Client Secret**（secret 只显示一次）。
2. 回到**整站应用**（不是 Bypass 应用），新增策略：Action `Service Auth`，Include `Service Token` → 选择刚创建的名称。
3. 脚本请求时同时带 Access 头和 Worker 的 Bearer：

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

浏览器不需要手动加这两个头，Access cookie 会自动带上。Service token 是长期凭据，放在密码管理器或 0600 文件里，不要进仓库、shell 历史或日志。泄漏后立即在 Access 里轮换。

### 4.5 验证 Access 边界

```bash
# 应 200，不应跳转登录
curl -i https://cp.example.com/api/health

# 应返回订阅内容（或空 200），不应跳转 Access
curl -i https://cp.example.com/sub/<token>

# 应返回 Worker 的 401 JSON，而不是 Access 登录页
curl -i -X POST https://cp.example.com/api/node/enroll

# 管理 API：只带 admin key 应被 Access 拦截；两套凭据都带才 200
curl -i -H "Authorization: Bearer $ADMIN_KEY" https://cp.example.com/api/admin/nodes
```

注意：

- Access 只在 Cloudflare 边缘生效；`npm run dev` 的本地 8787 不受保护。
- 只要存在 `workers.dev`、preview URL 或另一条 route，Access 就能被绕过。模板已关闭，不要手动打开。
- Access 不替代 admin key；两者是独立的两个门槛。
- `Bypass` 只用于 `/sub/*`、`/api/node/*`、`/api/health` 三个公开路径；不要给 `/admin` 或 `/api/admin` 加 Bypass，否则管理面就失去保护。
- 节点主机不经过 Cloudflare，Access 管不到它；节点安全靠只开 TCP 80/443、UDP 443 与 ICMP echo，禁用密码登录，主机软件包每周自动更新。

## 5. 添加节点

### 5.1 先建节点行与 token

面板：**Nodes → Add node**。ID 只能是小写字母和数字、1–32 位（例如 `node1`）；Label 任意。创建后在节点页把 **Domain** 改成 `node1.example.com` 并保存——这个域名会进入 REALITY 的 `serverNames` 和分享链接。

节点页右上角 **Re-generate token**（首次也用它）→ 确认 → 复制弹出的 token。面板只存哈希，token 只显示一次。关闭对话框后无法再取回，只能重新生成（旧 token 立即失效）。

API 等价方式：

```bash
ADMIN_KEY=$(grep '^ADMIN_KEY=' .env.admin | cut -d= -f2-)
CP=https://cp.example.com

curl -sS -H "Authorization: Bearer $ADMIN_KEY" -H 'Content-Type: application/json' \
  -d '{"id":"node1","label":"First node","address":"node1.example.com"}' \
  $CP/api/admin/nodes

curl -sS -X POST -H "Authorization: Bearer $ADMIN_KEY" \
  $CP/api/admin/nodes/node1/token
```

先建好 DNS：`node1.example.com` 的 A 记录指向节点 IP，**仅 DNS**（灰云）。REALITY 和 nginx 都必须直连 443；如果让记录经过 Cloudflare，隧道会坏。

### 5.2 拉镜像并启动容器

主机只需要 Docker 与 compose 插件，以及镜像本身；其余都在容器里。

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

# 一次性 enroll：token 走 stdin，不进参数列表
printf '%s\n' '<粘贴节点 token>' | docker run --rm -i \
  --entrypoint "$BINARY" -v vela-etc:/etc/vela "$IMAGE" \
  enroll --cp https://cp.example.com --node node1 \
  --nginx-conf-path /etc/nginx/http.d/vela-decoy.conf

docker compose -f /etc/vela/compose.yaml up -d
```

对外发布 80/tcp、443/tcp 与 443/udp，别的都不需要暴露。`vela-etc` 存放身份与证书目录，丢失要重新 enroll；`vela-state` 存放状态文件、运行配置与 geodata，丢失只需一次同步。日志：

```bash
docker compose -f /etc/vela/compose.yaml ps
docker compose -f /etc/vela/compose.yaml logs -n 50
```

升级：改 compose 文件里的 tag 后 `docker compose up -d`，或者交给 watchtower 一类的自动更新器。镜像里带着内核、nginx 和服务端，升级三者一起换；容器里手工改过的文件会在下次重建时消失，这是刻意的。geodata 仍由面板 **Maintenance → Refresh Geodata** 刷新。

### 5.3 方式二：cloud-init

cloud-config 由面板生成：它是给 Alpine 3.22+ / OpenRC 且带 cloud-init 的镜像用的一次性文档，不需要手改。它会设置 BBR 与 fd 上限、安装 Docker 与 nftables（只开 TCP 80/443、UDP 443 与 ICMP echo）、禁用并移除 sshd、写 compose 文件、执行一次 enroll 并启动服务。主机软件包由文档写入的每周任务自动更新，节点镜像只经面板更新。首次启动后节点没有 SSH，后续全部通过面板管理；故障按不可变基础设施处理，销毁重建。

步骤：

1. 按 5.1 建好节点、Domain 和 DNS。
2. 生成 token（5.1）。对话框里 token 旁边就是已经填好的 cloud-config——节点 id、面板地址、镜像和入口都已就位，token 只在这里出现一次。复制它。
3. 在 VPS 服务商处创建 Alpine 3.22+ 实例，把该文件作为 **user-data** 传入；防火墙放行入站 TCP 80/443、UDP 443 与 ICMP echo（22 不需要，模板会禁用 sshd）。
4. 等待首启完成。面板上节点的 `Health` 变为 `healthy`、`Applied` 追上 `Desired` 即成功；失败时通过服务商控制台看 `/var/log/cloud-init-output.log`。
5. 首启失败不要原地修：销毁实例，用新的 node id 和 token 重建。`cloud-init` 只跑一次。

安全注意：token 在 user-data 中，服务商的元数据会保留它；模板会删除主机上的 `/root/vela.env` 和 bootstrap 文件，但删不掉服务商侧记录。只在可信服务商使用；吊销方式是删除面板节点行（token 立即失效）。渲染后的 user-data 不要提交到仓库。

该模板是 Alpine/OpenRC 专用；其他发行版请自行安装 Docker 后按 5.2 操作，不要直接把 OpenRC 脚本套到 systemd 主机上。

### 5.4 写第一份流量转发工具内核配置

节点页 → **Configuration**：

1. 点 **Base config** → 确认。编辑器得到空骨架：`inbounds: []`、唯一的 `BLOCK` blackhole outbound、空 routing。
2. 右侧 **Presets → REALITY inbound → Apply**。默认值来自节点 Domain 与 decoy socket：
   - 监听 443；
   - `dest=/dev/shm/lessv-decoy.sock`；
   - `serverNames=[node1.example.com]`；
   - 随机 8 位十六进制 `shortId`；
   - vision 流控；
   - `privateKey` 留空，渲染时由面板生成并注入，私钥不会出现在前端。
3. 检查合并后的完整 JSON，按 **Save config**。预设不会自动保存。预设还包括 WARP outbound 和按 `geoip:`/`geosite:` 的封禁规则；它们同样只合并到编辑器，必须自己保存。

等 ≤60 秒，`GET /api/admin/nodes/node1/sync`（或节点页状态）应满足 `applied_hash == desired_hash`、`health=ok`。若配置非法，节点会保留上一份可用配置并把错误写进 `last_error`，面板会显示。

需要额外出口时，在配置里加 outbound（`freedom` 为直连，WARP 预设会生成 masque 出站（CONNECT-IP over HTTP/3，要求节点 Xray ≥ 26.10.21），其余按上游出口处理），再给用户分配。`BLOCK` 是未匹配流量的默认路由，永远不能分配给用户。保存配置会把每个 inbound/outbound 登记进端点注册表；改 tag 不会丢用户授权、REALITY 密钥或链接变体。

不要手工改节点上的 `/var/lib/vela/config.json`；面板是唯一事实来源，节点会在下次拉取时覆盖。

### 5.5 签发并分配证书

节点域名必须是 `serverNames` 覆盖的名字，且证书分配给该节点后，nginx 假站点才会拿到证书。

1. 面板 **Certificates → Add domain**：选择 zone（通常自动解析），输入 `node1.example.com`；需要通配符时勾选 include wildcard。创建。
2. 点 **Test issue**：完整跑一遍 ACME/DNS-01，但只更新 staging 的 current，不动生产；用来验证 DNS 与 CAA 可达性，不消耗生产限额。
3. 成功后点 **Issue**，在确认框输入完整域名。Let's Encrypt 生产限额是每域名每周 5 张；失败不要循环重试。
4. 节点页 **Certificates** 标签：勾选 `node1.example.com`，环境选 **Production**（默认），**Save assignment**。
5. 等节点拉取：面板显示 `cert_synced_at`、`nginx_ok=1`。节点把证书写到 `/etc/vela/certs/<域名路径>/current/`，生成 nginx decoy 配置，执行 `nginx -t` 并 reload。流量转发工具内核不会重启。

验证：

```bash
curl -I http://node1.example.com     # 301 到 https
curl -I https://node1.example.com    # 200，证书有效（不用 -k）
```

用 staging 时，测试客户端需要信任 Let's Encrypt staging 根；staging 证书不续期，7 天后清扫。生产证书由每日 03:17 UTC cron 自动续期，续期后节点自动跟随，不需要重新分配。

### 5.6 建用户、发订阅、客户端验证

1. **Users → Add user**：用户名、状态、可选到期时间；在 **Access by node** 里勾选节点，选择允许的 inbound 与 outbound；**Create user**。`BLOCK` 不会出现在出口列表里。
2. 等 `applied_hash == desired_hash`（节点下一次心跳 + apply）。
3. 用户列表 **Share** → **Subscription → Generate**。地址形如：

   ```
   https://cp.example.com/sub/<token>
   ```

   这个 URL 是 bearer capability：拿到它就能取订阅。泄漏后在同一个卡片点 **Rotate**，旧 URL 立即失效。
4. 导入客户端：
   - v2rayN / NekoBox / Shadowrocket / Hiddify：直接导入 URL，得到 base64 的 VLESS 链接列表；
   - Clash Verge / FlClash / mihomo：UA 含 `clash`/`mihomo`/`stash` 时返回 mihomo 配置；也可以强制 `?target=clash`；
   - `?target=uri` 强制回到 VLESS 列表。

   **Names → Subscription title** 可给订阅加显示标题（例如 `Vela · {username}`，字段 `{username}` `{status}`）；服务器以 `profile-title: base64:…` 头下发，v2rayN、Clash Verge 这类客户端会显示它。留空则不下发该头，行为与之前完全一致。
5. 探针：

   ```bash
   # 在客户端侧，通过隧道访问
   curl https://api.ipify.org        # 应返回节点出口 IP
   curl https://node1.example.com/   # 应 200，证书有效
   ```

   隧道内外看到的是同一张 `tlsserver` 证书：REALITY 把非 REALITY 流量转给 nginx 假站点。浏览器里应看到绿色“Your Connection is secure”卡片，展示访客出口 IP。

节点页 **Links** 标签按端点列出可用链接；同一 inbound 的额外变体（CDN 前置、另一个端口、不同 SNI）只覆盖 URI 参数，不进入运行时配置。节点没有 Domain 时不会生成链接。

顶部 **Names** 页面用一条格式串统一命名所有生成的链接（默认 `{node} · {subject} → {outbound}`，可用字段 `{node}` `{node_id}` `{inbound}` `{inbound_tag}` `{link}` `{link_id}` `{outbound}` `{outbound_tag}` `{subject}` `{protocol}`）；某个组合需要特殊名字时在同一页单独覆盖，覆盖优先于格式。改名只影响客户端导入的链接，不会让节点重新渲染。

## 6. 日常运维与排障

| 现象 | 先检查 | 处理 |
|---|---|---|
| 节点一直不出现 | DNS 是否 DNS only、是否发布 TCP 80/443 与 UDP 443、出站 80/443 与镜像仓库、token 是否复制完整、主机时间 | 修网络/重建 token；`docker compose -f /etc/vela/compose.yaml logs -n 50` |
| 面板有节点但 `health` 不对 | `last_error`、`applied_hash` 与 `desired_hash` | 看节点日志（节点在应用前会校验配置） |
| 配置保存后不生效 | JSON 是否合法、REALITY `privateKey` 是否留空、`serverNames` 是否覆盖域名 | 修正配置并 Save；节点保留上一份可用配置 |
| `nginx_ok=0` | `nginx_error` | decoy 的 TLS 库在镜像里；确认跑的是哪个 tag 并重建镜像 |
| 证书签发失败 | `issue_runs` 的 phase/error；DNS token 的 zone 权限；CAA；LE 限额 | 先用 Test issue；生产失败不要循环重试 |
| 节点拿不到证书 | 是否在节点 Certs 页勾选、环境是否选对、`cert_etag` 是否卡住 | 重新保存 assignment；对比 manifest ETag |
| 订阅为空 | 用户是否 disabled/过期、是否有 inbound/outbound 授权、节点是否配置了地址 | 修授权或状态；空 body 是 200，不是 404 |
| Clash 连不上但网页能开 | 客户端是否支持 REALITY + `support-x25519mlkem768`、是否用 chrome 指纹 | 用面板生成的 mihomo 配置；不要手改 URI |
| WARP 预设 502 | Cloudflare WARP 注册接口是否可达 | 重试；面板不会写入半份配置 |

节点维护：

- **Refresh Geodata**：从上游 rules-dat 发布页下载 full 版 `geoip.dat`/`geosite.dat`，校验后重启流量转发工具内核；首次无条件安装，之后配置里出现 `geoip:`/`geosite:` 时每 7 天自动刷新。
- 动作状态显示在节点 header，并可从 `/api/admin/nodes/<id>/sync` 的 `actions` 读取。
- **内核不由面板更新**：内核在镜像里，升级方式就是换镜像（见 5.2）。

删除节点：节点页 **Delete** 会删除该节点的 token、配置、用户授权、端点注册表、REALITY 密钥和证书分配；证书域名与签发历史属于域级资源，不受影响。机器仍会运行最后一份配置，需要单独销毁。重新生成 token 会让旧 token 立即失效，已有节点必须更新 `node.toml` 才能重新连上。

备份：至少备份 `KEY_SECRET`、`.env.production` 和 D1（Cloudflare 控制台的 D1 导出/时间点恢复）。D1 里既有状态也有证书产物。没有 `KEY_SECRET`，数据库里的 REALITY/证书/ACME 私钥都无法解密；证书可以重签，但私钥不能。

## 7. 安全边界与已知限制

- 每个已存储的 admin key 都等价 root；脚本是引导与找回路径。Cloudflare Access 是额外门槛，不是替代品。
- `KEY_SECRET` 不可轮换；换掉它，历史节点密钥、证书私钥、ACME 账户全部不可读。
- 节点 token 只存哈希、只显示一次；`vela-etc` 卷里的 token 文件（`/etc/vela/node.toml`）必须保持 0600。
- 订阅 URL 是能力凭据；泄漏即等于把该用户的订阅交给对方，及时 Rotate。
- cloud-init 的 token 存在 user-data 和服务商元数据里；不可信服务商不要用。
- `expire` 只影响订阅资格（过期用户拿到空订阅），`status=disabled` 才会从流量转发工具内核配置移除。
- Clash 订阅只生成 `proxies`、一个 `SELECT` 组和 `MATCH` 规则；按目的地分流请在客户端自行添加。
- REALITY 私钥若派生不出公钥（例如配置里留了占位符），链接没有 `pbk`，该链接无法完成 REALITY 握手。
- 删除节点不会远程清空机器上的配置；节点仍需单独下线。
- nginx decoy 配置与 `index.html` 由服务端生成/托管；删掉 `index.html` 里的标记即可自定义，但换镜像会刷新未自定义的页面。
- decoy 固定 TLS 1.3 + `X25519MLKEM768:X25519`，没有非 PQ 回退；这一切只在镜像里配置。
- `X-Vela-Server` 是服务端身份头（旧构建发送的 `X-Lessv-Node` 仍被接受），`/dev/shm/lessv-decoy.sock` 是 REALITY 的 `dest`：两者都是冻结的协议值，不是产品名。
- `BLOCK` 必须是大写；小写 `block` 会被当作可路由出口。
- WARP 注册依赖 Cloudflare 的 app API，失败会显示 502，不会写半份配置；每次预览预设都会注册一个新设备，面板不保存设备凭据。
- GeoIP 使用 rules-dat full 版；lite 版不能用于任意地区代码的 `geoip:` 规则。
- staging 证书不续期，7 天后清扫；长期测试节点需要重新 Test issue。
- 本文以协议 3 与 `vela-server` 镜像为例；具体镜像 tag 以服务端仓库为准。

## 8. 延伸文档

- 节点 ↔ 面板协议：[`docs/PROTOCOL.md`](docs/PROTOCOL.md)
- 证书、nginx、故障处理：[`docs/OPERATIONS.md`](docs/OPERATIONS.md)
- 架构、开发、测试、发布：[`docs/dev/`](docs/dev/README.md)
