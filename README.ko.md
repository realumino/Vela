# Vela

[English](README.md) · [简体中文](README.zh-CN.md) · [فارسی](README.fa.md) · [Русский](README.ru.md) · [조선어](README.ko.md) · [Türkmençe](README.tk.md)

## 화면 갈무리

![개요](docs/images/admin-overview.png)

*개요: 마디마다 마지막 박동 시점의 상태.*

![마디 세부정보](docs/images/admin-node.png)

*마디 세부정보: 수렴 상태, 미끼 사이트와 마디가 제공하는 증명서.*

![증명서](docs/images/admin-certificates.png)

*증명서: Let's Encrypt 도메인, 생산과 예비.*

## 1. Vela란 무엇인가

Vela는 흐름전달봉사를 자체적으로 운영하기 위한 관리평면입니다. 관리평면은 Cloudflare
Workers에서 실행되고, 관리용 SPA는 `/admin` 아래에서 봉사되며, 각 마디에서는
[LessV-Node](https://github.com/realumino/vela-server)에서 관리하는 `vela-server`
홀씨그림이 돕니다. 마디는 원하는 설정과 증명서를 관리평면에서 당겨옵니다.
관리평면은 마디에 먼저 련결하지 않습니다.

```
열람기 ── /admin ─────────────► Worker (Hono + 정적 SPA)
                                   │  /api/admin/*  ← admin key
                                   │  /api/node/*   ← 마디 토큰
                                   │  /sub/{token}  ← 구독 토큰
                                   ▼
                                  D1 (상태와 증명서) · Workflow (ACME)

사용자 ── /sub/{token} ──► 구독 ──► 련결주소 (D1에서 생성)

마디 ── 흐름전달도구핵심 (REALITY :443) ──► vela-server (홀씨그림)
        ▲ nginx 위장누리집 (Unix socket) │
        └── 증명서파일 ◄── GET /api/node/certs ◄── ACME (DNS-01)
```

마디의 배치형식은 하나만 지원합니다. 흐름전달도구핵심의 REALITY가 443에서
듣고, `dest`는 본지의 Unix socket
`/dev/shm/lessv-decoy.sock`을 가리킵니다. nginx는 그 socket에서만 위장누리집을
봉사하고 80 포트는 HTTPS로 넘깁니다. 증명서는 nginx의것이고
흐름전달도구핵심에는 증명서가 없습니다. 443 포트는 언제나
흐름전달도구핵심의것입니다. nginx가 443에서 듣게 하지 마십시오.

## 2. 준비

| 항목 | 요구 |
|---|---|
| Cloudflare | 이미 련결된 zone; Workers, D1, Workflows 사용 가능 |
| 본지 | Node.js 22 LTS+ 및 npm |
| 관리평면 주소 | 례: `cp.example.com`, Cloudflare (Custom Domain)를 거쳐야 함 |
| 마디 주소 | 례: `node1.example.com`, **DNS only**(회색구름), 마디 IP를 가리킴 |
| 마디 주계산기 | Docker와 compose 부속을 갖춘 임의의 Linux, root, TCP 80/443과 UDP 443이 비어있음 |
| 바깥련결 | 마디가 80/443에 접속할수 있어야 함: 홀씨그림 창고, 관리평면 HTTPS |
| 예비복사 | `KEY_SECRET`, `.env.production`, D1 예비복사, 마디 토큰 |

주계산기는 홀씨그림 하나를 쓰고 하나만 당겨옵니다. 흐름전달도구핵심, nginx,
량자이후 TLS 라이브러리는 모두 그 홀씨그림안에 있으므로 주계산기의 배포판과
OpenSSL 판본은 상관없습니다. 위장누리집은 `X25519MLKEM768:X25519`만 내놓으며
**고전적열쇠교환으로 되돌아가지 않습니다**. 그를 못하는 홀씨그림은 조용히
낮은 수준으로 내려가지 않고 적용단계에서 실패합니다.

권장순서: 먼저 Worker를 전개하고, 필요하면 Cloudflare Access를 켜며, 마지막에
마디를 추가합니다.

## 3. Cloudflare Worker 전개

### 3.1 코드를 받고 의존꾸러미 설치

```bash
git clone https://gitee.com/realumino/lessv.git
cd lessv
npm install
npm --prefix frontend install
```

### 3.2 현지 wrangler 설정 만들기

```bash
cp wrangler.example.jsonc wrangler.jsonc
```

`wrangler.jsonc`의 `routes`를 자기 관리평면 주소로 고칩니다:

```jsonc
"routes": [{ "pattern": "cp.example.com", "custom_domain": true }],
```

본보기에는 D1, Workflow, 매일 cron, SPA 자원이 이미 묶여있습니다.
`workers_dev: false`와 `preview_urls: false`를 그대로 두십시오. 관리평면은
공개 주소가 하나만 있어야 하며, 그렇지 않으면 Cloudflare Access를 우회할수
있습니다. `wrangler.jsonc`에는 실제 주소와 첫 전개 뒤에 기록되는 D1 id가
들어있으므로 gitignore에 있습니다.

### 3.3 봉인 열쇠 만들기

```bash
node -e "console.log('KEY_SECRET=' + require('node:crypto').randomBytes(32).toString('base64'))"
```

값을 `.env.production`에 씁니다(절대로 commit하지 마십시오):

```dotenv
KEY_SECRET=<base64-of-32-random-bytes>
```

```bash
chmod 600 .env.production
```

- `KEY_SECRET`은 자료기지에 있는 REALITY 비밀열쇠, 증명서 비밀열쇠,
  ACME 계정 비밀열쇠를 봉하는 AES-256-GCM 열쇠입니다. **돌릴수 없습니다**.
  돌리면 이미 저장된 모든 열쇠를 읽을수 없습니다. 한번만 만들고 오프라인
  예비복사를 두십시오. 이 판올림에 남은 유일한 전개 비밀열쇠입니다.
- 관리자 신분은 비밀열쇠가 아니라 자료기지의 줄입니다. 첫 열쇠는 **첫 전개
  뒤에** `node scripts/admin_key.mjs create --label operator-<yyyy-mm>
  --out .env.admin`으로 만듭니다(`--out`은 길만 찍고 token을 0600 파일에
  씁니다; 없으면 token은 한번만 보입니다). 그 뒤의 열쇠는 관리화면
  (Users → Admin keys)에서 발행하고 페기합니다. 모든 열쇠는 root와 같은 힘을
  가지며, 모두 페기되면 이 Script가 유일한 회복경로입니다.
- 현지 개발에는 `.dev.vars`, 생산에는 `.env.production`을 씁니다. 같은 값을
  두번 쓰지 마십시오.

### 3.4 DNS API 토큰 만들기

Cloudflare 관리화면 → My Profile → API Tokens → Create Token → Custom token:

- Permissions: `Zone → DNS → Edit`, `Zone → Zone → Read`
- Zone Resources: Include → Specific zone → 증명서 이름이 들어갈 zone

token을 안전한 곳에 두십시오. 첫 전개 뒤 관리화면 **Certificates → DNS
credentials**에서 붙여넣으십시오: **Verify**(zone 수를 보여줌) → **Save** →
**Enable**. Worker는 활성화된 줄만 사용합니다. 활성화된 줄이 없으면 모든
발급이 `no DNS credential configured`으로 실패합니다. Cloudflare 계정마다
하나씩 활성화하십시오. 각 인증서 도메인은 그 zone을 읽을 수 있는 활성화된
token이 처리합니다. 이 token은 `_acme-challenge` TXT 레코드를 만들고 지우며
zone 목록을 읽는 데 쓰이며, `wrangler login`의 인증정보와는 다른 것입니다.

### 3.5 전개

```bash
npm run deploy -- --secrets-file .env.production
```

`npm run deploy`는 SPA를 만들고 → `wrangler deploy`(첫 전개때 D1을 자동으로
만들고 id를 기록하며 Custom Domain을 붙임) → 원격 D1 migration 적용 →
`https://<관리평면주소>/api/health`가 200을 돌려주도록 요구합니다. 첫 전개는
`--secrets-file`로만 비밀열쇠를 넣을수 있습니다. 아직 존재하지 않는 Worker에
`wrangler secret put`을 쓸수 없기때문입니다.

### 3.6 검사

```bash
curl -fsS https://cp.example.com/api/health
# {"status":"ok"}

npx wrangler deployments list
npx wrangler workflows list
```

`https://cp.example.com/admin`을 열고 3.3에서 발행한 관리자 열쇠(또는
Users → Admin keys의 아무 열쇠)를 붙여넣으십시오. 화면이 열리는것은 SPA가
봉사된다는것만 뜻합니다. 마디목록이 보여야 D1과 관리 API가 정상입니다.

### 3.7 판올림, 되돌리기, 비밀열쇠 변경

```bash
git pull
npm install
npm --prefix frontend install
npm run deploy -- --secrets-file .env.production
```

- 코드 되돌리기: `npx wrangler rollback`. D1은 되돌리지 않습니다. migration은
  앞판과 호환되여야 합니다.
- 남은 전개 비밀열쇠는 `KEY_SECRET` 하나이며 돌리지 않습니다.
- 관리자를 더하거나 덜는것은 관리화면에서 열쇠를 발행하거나 페기하는
  일이고(`node scripts/admin_key.mjs`도 같습니다), DNS token들은
  **Certificates → DNS credentials**에서 저장하고 활성화하는 줄입니다 —
  전개도, 모든 열람기와 Script를 고치는 일도 없습니다. 쓰이는 열쇠가 하나도
  없으면 관리화면을 열수 없고, `node scripts/admin_key.mjs create`가 유일한
  회복경로입니다.
- 현지 건설검사: `npm run deploy -- --dry-run` (구름을 건드리지 않음).

## 4. Cloudflare Access (권장)

Cloudflare Access는 Cloudflare 경계에 신분확인층을 더합니다. 이것은
관리자 열쇠를 **대신하지 않습니다**. Worker는 여전히 Bearer 열쇠를 요구하며,
Access는 확인되지 않은 요청이 Worker에 이르지 못하게 할뿐입니다. 먼저
Worker를 전개한 다음 Access를 켜십시오. 전개 Script와 cloud-init이 모두
`/api/health`를 필요로 합니다.

### 4.1 무엇을 보호하고 무엇을 보호하지 말아야 하는가

| 경로 | Access 뒤에 두는가 | 리유 |
|---|---|---|
| `/admin*` | **예** | 관리 SPA와 정적자원; 사람만 등록함 |
| `/api/admin*` | **예** | 관리 API; 열람기는 Access 세션, Script는 봉사토큰을 씀 |
| `/api/node/*` | **아니오** | 마디 서버는 Bearer 토큰만 보내며 Access를 모름; 보호하면 모든 마디가 끊김 |
| `/sub/*` | **아니오** | 구독 클라이언트(v2rayN, Clash, Shadowrocket 등)는 Access를 거치지 못함; 보호하면 모든 구독이 끊김 |
| `/api/health` | **아니오** | 전개 Script와 cloud-init이 도달성검사에 씀; 응답은 상수임 |
| 마디 주소 `:443` | **해당없음** | 마디 A 레코드는 DNS only이며 흐름이 Cloudflare를 거치지 않음. 마디 방화벽은 TCP 80/443, UDP 443, ICMP echo만 엽니다 |

`/api/health`를 Access가 막으면 `npm run deploy`의 마지막 검사와 cloud-init의 기다림고리가 모두 실패합니다. 공개로 두십시오.

아래 방법은 전체주소 응용프로그람 하나로 관리면을 보호하고 세 공개경로에 Bypass를 두는것입니다. 우의 표는 그 최종결과입니다.

원칙: **관리면만 보호하십시오**. 마디면, 구독면, 건강검사면은 공개로
둡니다. 각각 자기 증표(마디 토큰, 구독 토큰, 또는 없음)를 가집니다.

### 4.2 전체 주소를 덮는 Access 응용프로그람 하나 만들기

`/admin`과 `/api/admin`에 Access 응용프로그람을 따로 만들지 마십시오. 두
응용프로그람은 서로 다른 응용프로그람 토큰을 내주며, SPA의 API 요청이 다시
인증을 요구받을수 있습니다. 전체 주소를 덮는 응용프로그람 하나를 만들어 두
경로가 같은 Access 세션을 쓰게 하십시오.

Zero Trust → Access controls → Applications → Create new application →
**Self-hosted and private** → Add public hostname:

- Domain: `cp.example.com`
- Path: **비움** (전체 주소를 보호; 응용프로그람 주소는
  `https://cp.example.com`)
- Session Duration: 례: 24시간
- Identity providers: One-time PIN(기본) 또는 자기 SSO
- Policy: Action `Allow`, Include `Emails` → 자기 전자우편주소

4.4단계에서 만드는 Service Auth 정책을 이 응용프로그람에 넣습니다.

### 4.3 공개경로를 위한 Bypass 응용프로그람 만들기

공개로 남아야 하는 경로마다 같은 Domain, 아래 Path, Action `Bypass`,
Include `Everyone` 정책을 가진 Self-hosted and private 응용프로그람을 하나 더
만드십시오.

| Path | 응용프로그람 주소 |
|---|---|
| `sub/*` | `https://cp.example.com/sub/*` |
| `api/node/*` | `https://cp.example.com/api/node/*` |
| `api/health` | `https://cp.example.com/api/health` |

더 구체적인 경로가 전체주소 응용프로그람보다 우선합니다. `Bypass`는 그
경로가 등록을 요구하지 않는다는 뜻입니다. Bypass 응용프로그람에 `Allow`
정책을 넣지 말고, `/admin`이나 `/api/admin`에 Bypass를 만들지 마십시오.
`/api/health`의 Bypass가 빠지면 전개검사와 cloud-init이 모두 실패합니다.

### 4.4 Script용 봉사토큰 만들기

Zero Trust → Access controls → Service credentials → Service tokens → Create:

1. 이름을 붙이고(례: `vela-ops`) **Client ID**와 **Client Secret**를
   복사합니다(secret은 한번만 보임).
2. **전체주소 응용프로그람**(Bypass가 아님)으로 돌아가 정책을 더합니다:
   Action `Service Auth`, Include `Service Token` → 방금 만든 토큰.
3. Script는 Access 머리글과 Worker Bearer를 함께 보냅니다:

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

열람기는 이 머리글을 손으로 넣지 않습니다. Access cookie가 넣어줍니다.
봉사토큰은 오래 사는 증표입니다. 비밀번호관리기나 0600 파일에 두고
자료고, shell 력사, 기록에는 두지 마십시오. 새여나가면 Access에서 즉시
돌리십시오.

### 4.5 Access 경계 검사

```bash
# 200이여야 하며 Access 등록으로 넘어가면 안됨
curl -i https://cp.example.com/api/health

# 구독 내용(또는 빈 200)이여야 하며 Access가 나오면 안됨
curl -i https://cp.example.com/sub/<token>

# Worker의 401 JSON이여야 하며 Access 등록화면이 나오면 안됨
curl -i -X POST https://cp.example.com/api/node/enroll

# 관리 API: 관리자 열쇠만 보내면 Access가 막음; 두 증표를 함께 보내면 200
curl -i -H "Authorization: Bearer $ADMIN_KEY" https://cp.example.com/api/admin/nodes
```

주의:

- Access는 Cloudflare 경계에서만 작용합니다. `npm run dev`의 현지 8787은
  보호되지 않습니다.
- `workers.dev`, preview URL 또는 다른 route가 있으면 Access를 우회할수
  있습니다. 본보기는 그것들을 꺼두었습니다. 켜지 마십시오.
- Access는 관리자 열쇠를 대신하지 않습니다. 두개는 서로 독립된 문입니다.
- `Bypass`는 세 공개경로(`/sub/*`, `/api/node/*`, `/api/health`)에만
  쓰십시오. `/admin`이나 `/api/admin`에 Bypass를 만들면 관리면이 그대로
  드러납니다.
  관리경로에만 응용프로그람을 만들면 경계가 분명해집니다.
- 마디 주계산기는 Cloudflare를 거치지 않으므로 Access가 보호할수 없습니다.
  마디안전은 TCP 80/443, UDP 443, ICMP echo만 려는 방화벽, 비밀번호없는
  SSH, 매주 자동으로 도는 주계산기 꾸러미 보안수정으로 이룹니다.

## 5. 마디 추가

### 5.1 마디 레코드와 토큰 만들기

관리화면: **Nodes → Add node**. id는 1–32자의 작은 영문자와 숫자(례: `node1`),
label은 임의의 글자입니다. 만든 다음 마디의 **Domain**을
`node1.example.com`으로 고치고 저장하십시오. 이 주소는 REALITY의
`serverNames`와 모든 공유련결에 들어갑니다.

마디화면 우측우의 **Re-generate token**(첫 토큰도 이것으로 만듬) → 확인 →
창에 나온 토큰을 복사하십시오. 관리평면은 해시만 저장하고 본문은 한번만
보여줍니다. 창을 닫으면 다시 볼수 없으며 새로 만들어야 합니다(옛 토큰은 즉시
무효).

API로 같은 일을 하기:

```bash
ADMIN_KEY=$(grep '^ADMIN_KEY=' .env.admin | cut -d= -f2-)
CP=https://cp.example.com

curl -sS -H "Authorization: Bearer $ADMIN_KEY" -H 'Content-Type: application/json' \
  -d '{"id":"node1","label":"First node","address":"node1.example.com"}' \
  $CP/api/admin/nodes

curl -sS -X POST -H "Authorization: Bearer $ADMIN_KEY" \
  $CP/api/admin/nodes/node1/token
```

먼저 DNS를 만드십시오. `node1.example.com`의 A 레코드가 마디 IP를 가리키고
**DNS only**(회색구름)이여야 합니다. REALITY와 nginx는 모두 443 직접련결을
필요로 합니다. Cloudflare를 거치게 하면 통로가 망가집니다.

### 5.2 홀씨그림을 당겨오고 홀씨를 시작하기

주계산기에는 compose 부속이 있는 Docker와 홀씨그림만 있으면 됩니다. 나머지는
홀씨안에서 돕니다.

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

# 한번 enroll: 토큰은 stdin으로 오고 인수목록에 남지 않습니다
printf '%s\n' '<paste node token>' | docker run --rm -i \
  --entrypoint "$BINARY" -v vela-etc:/etc/vela "$IMAGE" \
  enroll --cp https://cp.example.com --node node1 \
  --nginx-conf-path /etc/nginx/http.d/vela-decoy.conf

docker compose -f /etc/vela/compose.yaml up -d
```

바깥으로는 TCP 80, TCP 443, UDP 443만 내놓으며 다른것은 열 필요가 없습니다.
`vela-etc`는 신분과 증명서 나무를, `vela-state`는 상태파일과 실행설정, geodata를 담습니다.
`vela-etc`를 잃으면 다시 enroll해야 하고, `vela-state`를 잃으면 한번의
동기화만 치르면 됩니다. 기록:

```bash
docker compose -f /etc/vela/compose.yaml ps
docker compose -f /etc/vela/compose.yaml logs -n 50
```

판올림: compose 파일의 tag를 바꾸고 `docker compose up -d`를 실행하거나,
watchtower 같은 자동갱신기에 맡기십시오. 홀씨그림은 흐름전달도구핵심, nginx,
서버를 함께 담으므로 판올림은 세가지를 함께 바꿉니다. 홀씨안에서 손으로 고친
파일은 다음 재작성때 사라지며, 그것이 의도된것입니다. geodata는 여전히
관리화면(**Maintenance → Refresh Geodata**)에서 갱신합니다.

### 5.3 방식 B: cloud-init

cloud-config는 관리평면이 만듭니다. cloud-init이 도는 Alpine 3.22+ / OpenRC
화상에 쓰는 한번실행 문서이며 고칠곳이 없습니다. BBR과 fd 한계를 올리고,
Docker와 nftables(TCP 80/443, UDP 443, ICMP echo만)를 설치하고, sshd를 끄고
지우며, compose 파일을 쓰고, 한번 enroll한 다음 봉사를 시작합니다. 주계산기
꾸러미는 본보기가 쓰는 매주 보안수정 과업으로 갱신되고, 마디 홀씨그림은
관리화면으로만 바뀝니다. 첫 시작 뒤 마디에는 SSH가 없습니다. 관리화면에서
다스립니다. 고장난 마디는 고치지 않고 없애고 다시 만듭니다.

절차:

1. 5.1대로 마디, Domain, DNS를 만드십시오.
2. 토큰을 만드십시오(5.1). 창에는 토큰 옆에 이미 완성된 cloud-config가
   있습니다 — 마디 id, 관리평면 주소, 홀씨그림, entrypoint가 채워져 있고
   토큰은 여기서 한번만 보입니다. 그것을 복사하십시오.
3. VPS 봉사자에서 Alpine 3.22+ 실례를 만들고 그 파일을 **user-data**로
   넘기십시오. 봉사자 방화벽에서 들어오는 TCP 80/443, UDP 443, ICMP echo를
   려십시오(22는 필요 없음; 본보기가 sshd를 끔).
4. 첫 시작을 기다리십시오. 성공은 관리화면의 `Health: healthy`와 `Applied`가
   `Desired`를 따라잡는것입니다. 실패하면 봉사자 콘솔에서
   `/var/log/cloud-init-output.log`를 읽으십시오.
5. 실패한 첫 시작을 그자리에서 고치지 마십시오. 실례를 없애고 새 마디 id와
   토큰으로 다시 만드십시오. cloud-init은 한번만 돕니다.

안전주의: 토큰은 user-data에 있고 봉사자의 메터자료에 남습니다. 본보기는
주계산기의 `/root/vela.env`와 bootstrap 파일을 지우지만 봉사자쪽 기록은
지울수 없습니다. 믿을수 있는 봉사자에서만 쓰십시오. 페기는 관리화면에서 마디
레코드를 지우는것입니다(토큰은 즉시 무효). 생성된 user-data를 자료고에
commit하지 마십시오.

본보기는 Alpine/OpenRC 전용입니다. 다른 배포판에서는 Docker를 직접 설치하고
5.2를 따르십시오. OpenRC Script를 systemd 주계산기에 넣지 마십시오.

### 5.4 첫 흐름전달도구핵심 설정 쓰기

마디화면 → **Configuration**:

1. **Base config** → 확인. 편집기에는 뼈대가 들어옵니다: `inbounds: []`,
   하나의 `BLOCK` blackhole outbound, 빈 routing.
2. **Presets → REALITY inbound → Apply**. 기본값은 마디 Domain과 위장누리집
   socket에서 옵니다:
   - 443에서 듣기;
   - `dest=/dev/shm/lessv-decoy.sock`;
   - `serverNames=[node1.example.com]`;
   - 무작위 8자리 16진수 `shortId`;
   - vision 흐름제어;
   - `privateKey`는 비여있음. 관리평면이 생성할때 만들어 넣으므로 비밀열쇠가
     앞화면에 나타나지 않습니다.
3. 합쳐진 JSON을 검토하고 **Save config**를 누르십시오. Preset은 저절로
   저장되지 않습니다. 목록에는 WARP outbound와 `geoip:`/`geosite:` 차단규칙도
   있습니다. 그것들도 편집기에만 합쳐지며 직접 저장하여야 합니다.

약 60초 안에 `GET /api/admin/nodes/node1/sync`(또는 마디화면)가
`applied_hash == desired_hash`, `health=ok`를 보여야 합니다. 잘못된 설정은
이전의 쓸수 있는 설정을 그대로 두고 `last_error`에 오유를 쓰며 관리화면이
그것을 보여줍니다.

출구를 더 두려면 outbound를 더하십시오(`freedom`은 직접, WARP preset은
masque(CONNECT-IP over HTTP/3, Xray 26.10.21 이상 필요)를 만듬, 나머지는 상류출구). 다음 사용자에게 배정하십시오. `BLOCK`은
맞지 않는 흐름의 기본길이며 사용자에게 절대로 배정할수 없습니다. 설정을
저장하면 모든 inbound/outbound가 endpoint 등록부에 들어갑니다. tag를 고쳐도
사용자권한, REALITY 열쇠, 련결변형이 보존됩니다.

마디의 `/var/lib/vela/config.json`을 손으로 고치지 마십시오. 관리평면이
유일한 진실의 근원이며 다음 당겨오기가 파일을 덮어씁니다.

### 5.5 증명서 발급과 배정

마디 주소는 `serverNames`에 들어있어야 하고, 증명서가 마디에 배정되여야
nginx가 그것을 봉사할수 있습니다.

1. 관리화면 **Certificates → Add domain**: zone을 고르고(보통 자동),
   `node1.example.com`을 넣으십시오. 필요하면 include wildcard를 켜십시오.
   Create.
2. **Test issue**: ACME/DNS-01을 전부 실행하지만 staging의 current만 바꾸고
   생산은 건드리지 않습니다. DNS와 CAA 도달성을 생산한도없이 검사합니다.
3. 성공하면 **Issue**를 누르고 확인창에 정확한 도메인을 치십시오. Let's
   Encrypt 생산은 도메인당 주당 5장입니다. 실패를 고리로 되풀이하지 마십시오.
4. 마디화면 **Certificates** 탭: `node1.example.com`을 표시하고 환경을
   **Production**(기본)으로 고른 다음 **Save assignment**를 누르십시오.
5. 당겨오기를 기다리십시오. 관리화면에 `cert_synced_at`, `nginx_ok=1`이
   보입니다. 마디는 증명서를 `/etc/vela/certs/<domain path>/current/`에 쓰고
   nginx 위장설정을 만들며 `nginx -t`와 reload를 실행합니다. 흐름전달도구핵심은
   다시 시작하지 않습니다.

검사:

```bash
curl -I http://node1.example.com     # https로 301
curl -I https://node1.example.com    # 200, 유효한 증명서 (-k 없이)
```

staging을 쓰면 검사 클라이언트가 Let's Encrypt staging 뿌리를 믿어야 합니다.
staging 증명서는 갱신되지 않고 7일 뒤 지워집니다. 생산 증명서는 매일 03:17
UTC cron이 자동으로 갱신하며 마디는 다시 배정하지 않아도 따라갑니다.

### 5.6 사용자 만들기, 구독 발급, 클라이언트 검사

1. **Users → Add user**: 사용자이름, 상태, 만료날자(선택); **Access by
   node**에서 마디를 고르고 허용할 inbound/outbound를 표시한 다음 **Create
   user**. `BLOCK`은 출구목록에 나오지 않습니다.
2. `applied_hash == desired_hash`가 되기를 기다리십시오(다음 생존신호와
   적용).
3. 사용자목록 **Share** → **Subscription → Generate**:

   ```
   https://cp.example.com/sub/<token>
   ```

   이 URL은 bearer capability입니다. 가진 사람은 구독을 받을수 있습니다.
   새여나가면 같은 카드에서 **Rotate**를 누르십시오. 옛 URL은 즉시
   무효가 됩니다.
4. 클라이언트에 넣기:
   - v2rayN / NekoBox / Shadowrocket / Hiddify: URL을 넣으면 base64 VLESS
     목록을 받습니다;
   - Clash Verge / FlClash / mihomo: user-agent에
     `clash`/`mihomo`/`stash`가 있으면 mihomo 설정을 받습니다.
     `?target=clash`로 강제할수 있습니다;
   - `?target=uri`는 VLESS 목록을 강제합니다.

   **Names → Subscription title**은 프로필에 표시 이름을 붙입니다(예:
   `Vela · {username}`, 필드 `{username}`, `{status}`). 이름은
   `profile-title: base64:…` 헤더로 나가며 v2rayN, Clash Verge 같은
   클라이언트가 보여줍니다. 비워 두면 헤더를 보내지 않아 응답이 이전과
   똑같습니다.
5. 클라이언트쪽 검사:

   ```bash
   curl https://api.ipify.org        # 마디 출구 IP가 나와야 함
   curl https://node1.example.com/   # 200과 유효한 증명서여야 함
   ```

   통로안과밖에서 같은 `tlsserver` 증명서를 봅니다. REALITY가 REALITY가 아닌
   흐름을 nginx 위장누리집에 넘기기때문입니다. 열람기에는 방문자의 출구 IP와
   함께 초록색 "Your Connection is secure" 카드가 보여야 합니다.

마디화면 **Links** 탭은 endpoint별로 쓸수 있는 련결을 보여줍니다. 같은
inbound의 추가 변형(CDN 앞단, 다른 포트, 다른 SNI)은 URI 매개변수만 바꾸며
실행설정에는 들어가지 않습니다. Domain이 없는 마디는 련결을 만들지 않습니다.

**Names** 화면은 하나의 형식 문자열(기본 `{node} · {subject} → {outbound}`;
필드 `{node}`, `{node_id}`, `{inbound}`, `{inbound_tag}`, `{link}`,
`{link_id}`, `{outbound}`, `{outbound_tag}`, `{subject}`, `{protocol}`)로 모든
련결의 이름을 정합니다. 특정 조합은 같은 화면에서 따로 이름을 지정할수 있고,
그 이름이 형식보다 우선합니다. 이름 변경은 클라이언트가 가져가는 련결만
바꾸며 마디를 다시 렌더하지 않습니다.

## 6. 운영과 고장수리

| 증상 | 먼저 볼것 | 고치기 |
|---|---|---|
| 마디가 끝내 나타나지 않음 | DNS가 DNS only인가; 내놓은 TCP 80/443과 UDP 443; 나가는 80/443과 홀씨그림 창고; 토큰을 온전히 복사했는가; 주계산기 시계 | 망을 고치거나 새 토큰을 만드십시오; `docker compose -f /etc/vela/compose.yaml logs -n 50` |
| 마디는 있으나 `health`가 틀림 | `last_error`, `applied_hash`와 `desired_hash` | 마디 기록(마디가 적용 전에 설정을 검사합니다) |
| 설정을 저장해도 적용되지 않음 | JSON 정확성; REALITY `privateKey`가 비였는가; `serverNames`가 도메인을 덮는가 | 고치고 Save; 마디는 이전의 쓸수 있는 설정을 지킴 |
| `nginx_ok=0` | `nginx_error` | 위장누리집의 TLS 라이브러리는 홀씨그림안에 있습니다; 어느 tag가 도는지 보고 홀씨그림을 다시 만드십시오 |
| 증명서 발급 실패 | `issue_runs`의 phase/error; DNS 토큰의 zone 범위; CAA; LE 한도 | 먼저 Test issue; 생산 실패를 고리로 되풀이하지 마십시오 |
| 마디가 증명서를 받지 못함 | 배정표시; 환경이 맞는가; `cert_etag`가 걸렸는가 | 배정을 다시 저장하고 manifest ETag를 비교하십시오 |
| 구독이 비여있음 | 사용자가 disabled/만료; inbound/outbound 권한없음; 마디 address 없음 | 권한이나 상태를 고치십시오; 빈 body는 200이며 404가 아님 |
| Clash는 련결되나 누리집이 안열림 | 클라이언트가 REALITY + `support-x25519mlkem768`를 지지하는가; chrome 지문 | 생성된 mihomo 설정을 쓰십시오; URI를 손으로 고치지 마십시오 |
| WARP preset이 502 | Cloudflare WARP 등록 API 도달성 | 다시 시도하십시오; 관리평면은 절반설정을 쓰지 않음 |

마디 보수:

- **Refresh Geodata**: 상류 rules-dat 발표본에서 full `geoip.dat`/
  `geosite.dat`를 받고 검사한 다음 흐름전달도구핵심을 다시 시작합니다. 처음에는
  조건없이 설치하고, 그 다음 설정에 `geoip:`/`geosite:`가 있는한 7일마다 갱신합니다.
- 동작의 상태는 마디 머리부분과 `GET /api/admin/nodes/<id>/sync`의
  `actions`에 보입니다.
- **흐름전달도구핵심은 관리화면에서 판올림하지 않습니다.** 홀씨그림안에 있으므로
  판올림은 곧 홀씨그림 교체입니다(5.2).

마디 삭제: **Delete**는 그 마디의 토큰, 설정, 사용자권한, endpoint 등록부,
REALITY 열쇠, 증명서 배정을 지웁니다. 증명서 도메인과 발급력사는 도메인
자원이므로 영향을 받지 않습니다. 주계산기는 마지막 설정을 계속 실행하므로
따로 없애야 합니다. 토큰을 새로 만들면 옛 토큰은 즉시 무효가 되며, 이미 있는
마디는 `node.toml`을 고쳐야 다시 련결됩니다.

예비복사: 적어도 `KEY_SECRET`, `.env.production`, D1(관리화면의 export 또는
point-in-time restore)을 복사하십시오. D1에는 상태와 증명서 산물이 함께
있습니다. `KEY_SECRET`이 없으면 자료기지의 REALITY/증명서/ACME 비밀열쇠를 풀수
없습니다. 증명서는 다시 발급할수 있지만 비밀열쇠는 그럴수 없습니다.

## 7. 안전경계와 알려진 한계

- 저장된 모든 관리자 열쇠는 root와 같은 힘을 가집니다. Script가 첫 열쇠 발행과
  회복경로입니다. Cloudflare Access는 추가 문이며
  대신하는것이 아닙니다.
- `KEY_SECRET`은 돌릴수 없습니다. 돌리면 저장된 모든 마디열쇠, 증명서열쇠,
  ACME 계정을 읽을수 없습니다.
- 마디 토큰은 해시로만 저장되고 한번만 보입니다. `vela-etc` 론안의 토큰
  파일(`/etc/vela/node.toml`)은 0600을 지켜야 합니다.
- 구독 URL은 capability 증표입니다. 새면 그 사용자의 구독을 넘겨주는것과
  같습니다. 즉시 Rotate하십시오.
- cloud-init은 토큰을 user-data와 봉사자 메터자료에 둡니다. 믿을수 없는
  봉사자에서는 쓰지 마십시오.
- `expire`는 구독자격에만 영향을 줍니다(만료사용자는 빈 구독). `status=disabled`
  는 사용자를 흐름전달도구핵심 설정에서 지웁니다.
- Clash 구독은 `proxies`, 하나의 `SELECT` 모임, `MATCH` 규칙만 만듭니다. 목적지별
  분기는 클라이언트에서 더하십시오.
- REALITY 비밀열쇠에서 공개열쇠를 얻을수 없으면(례: 설정에 자리표시자가 남음)
  련결에 `pbk`가 없고 REALITY 악수가 끝나지 않습니다.
- 마디를 지워도 주계산기의 적용된 설정은 지워지지 않습니다. 주계산기는 따로
  퇴역시키십시오.
- nginx 위장설정과 `index.html`은 서버가 만들고 관리합니다. `index.html`의
  표식을 지우면 사용자정의가 되지만, 홀씨그림 판올림은 고치지 않은 화면을
  새로 고칩니다.
- 위장누리집은 TLS 1.3 + `X25519MLKEM768:X25519`이며 비PQ 되돌림이 없습니다.
  이것을 설정하는곳은 홀씨그림안뿐입니다.
- `X-Vela-Server`는 서버 신분 머리말(옛 이름 `X-Lessv-Node`도 받습니다)이고
  `/dev/shm/lessv-decoy.sock`은 REALITY의 `dest`입니다. 둘 다 제품이름이 아니라
  굳어진 프로토콜값입니다.
- `BLOCK`은 큰글자여야 합니다. 작은글자 `block`은 길이 있는 출구로
  취급됩니다.
- WARP 등록은 Cloudflare app API를 씁니다. 실패하면 502를 돌려주며 절반설정을
  쓰지 않습니다. preset을 미리볼때마다 새 장치가 등록되며, 관리평면은 장치
  증표를 저장하지 않습니다.
- GeoIP는 rules-dat full판을 씁니다. lite판은 임의 지역의 `geoip:` 규칙에
  부족합니다.
- staging 증명서는 갱신되지 않고 7일 뒤 지워집니다. 오래 사는 시험마디는
  Test issue를 다시해야 합니다.
- 이 설명서는 프로토콜 3과 `vela-server` 홀씨그림을 설명합니다. 현재 tag는
  서버 자료고에서 보십시오.

## 8. 더 읽을것

- 마디 ↔ 관리평면 프로토콜: [`docs/PROTOCOL.md`](docs/PROTOCOL.md)
- 증명서, nginx, 고장수리: [`docs/OPERATIONS.md`](docs/OPERATIONS.md)
- 구조, 개발, 시험, 발표: [`docs/dev/`](docs/dev/README.md)
