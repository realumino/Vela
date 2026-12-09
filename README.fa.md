# Vela

[English](README.md) · [简体中文](README.zh-CN.md) · [فارسی](README.fa.md) · [Русский](README.ru.md) · [조선어](README.ko.md) · [Türkmençe](README.tk.md)

## تصاویر

![نمای کلی](docs/images/admin-overview.png)

*نمای کلی: وضعیت هر گره در آخرین ضربان.*

![جزئیات گره](docs/images/admin-node.png)

*جزئیات گره: همگرایی، سایت فریب و گواهی‌هایی که گره ارائه می‌دهد.*

![گواهی‌ها](docs/images/admin-certificates.png)

*گواهی‌ها: دامنه‌های Let's Encrypt در محیط تولید و آزمون.*

## ۱. Vela چیست

Vela یک صفحهٔ مدیریت خودمیزبان برای سرویس هدایت ترافیک است. صفحهٔ کنترل
روی Cloudflare Workers اجرا می‌شود؛ پنل مدیریت یک SPA React زیر `/admin`
است؛ هر گره تصویر `vela-server` را که در
[LessV-Node](https://github.com/realumino/vela-server) نگهداری می‌شود اجرا
می‌کند. گره‌ها پیکربندی و گواهی‌های موردنظر خود را از صفحهٔ کنترل می‌کشند.
صفحهٔ کنترل هرگز به گره متصل نمی‌شود.

```
مرورگر ── /admin ─────────────► Worker (Hono + SPA ایستا)
                                  │  /api/admin/*  ← admin key
                                  │  /api/node/*   ← توکن گره
                                  │  /sub/{token}  ← توکن اشتراک
                                  ▼
                                 D1 (وضعیت و گواهی‌ها) · Workflow (ACME)

کاربر ── /sub/{token} ──► اشتراک ──► پیوندها (رندر از D1)

گره ── هستهٔ ابزار هدایت ترافیک (REALITY :443) ──► vela-server (تصویر)
       ▲ سایت فریبندهٔ nginx (سوکت یونیکس) │
       └── فایل‌های گواهی ◄── GET /api/node/certs ◄── ACME (DNS-01)
```

فقط یک توپولوژی گره پشتیبانی می‌شود: هستهٔ ابزار هدایت ترافیک با REALITY
روی 443 گوش می‌دهد و `dest` آن به سوکت یونیکس محلی
`/dev/shm/lessv-decoy.sock` اشاره می‌کند؛ nginx فقط روی همان سوکت سایت
فریبنده را سرو می‌کند و پورت 80 را به HTTPS هدایت می‌کند. گواهی‌ها متعلق
به nginx هستند؛ هستهٔ ابزار هدایت ترافیک گواهی ندارد. پورت 443 همیشه مال
هستهٔ ابزار هدایت ترافیک است—هرگز nginx را روی 443 قرار ندهید.

## ۲. پیش‌نیازها

| مورد | نیاز |
|---|---|
| Cloudflare | یک zone متصل؛ Workers، D1 و Workflows در دسترس |
| ماشین محلی | Node.js 22 LTS+ و npm |
| میزبان صفحهٔ کنترل | مثلاً `cp.example.com`، با Cloudflare (Custom Domain) |
| میزبان گره | مثلاً `node1.example.com`، فقط **DNS** (ابر خاکستری)، به IP گره |
| ماشین گره | هر لینوکسی با Docker و افزونهٔ compose، دسترسی root، پورت‌های TCP 80 و 443 و UDP 443 آزاد |
| خروجی | گره به 80/443 دسترسی دارد: رجیستری تصویر و HTTPS صفحهٔ کنترل |
| پشتیبان | `KEY_SECRET`، `.env.production`، پشتیبان D1 و توکن‌های گره |

میزبان فقط یک کانتینر و یک تصویر دارد. هسته، nginx و کتابخانهٔ TLS پساکوانتومی
داخل همان تصویر هستند، پس توزیع میزبان و نسخهٔ OpenSSL آن اهمیتی ندارد: سایت
فریبنده فقط `X25519MLKEM768:X25519` را ارائه می‌دهد و **هیچ بازگشت به تبادل
کلید کلاسیک ندارد**؛ تصویری که این کار را نمی‌تواند در apply شکست می‌خورد، نه
اینکه بی‌صدا تنزل کند.

ترتیب پیشنهادی: ابتدا Worker را مستقر کنید، سپس در صورت تمایل Cloudflare
Access را فعال کنید، و در آخر گره اضافه کنید.

## ۳. استقرار Cloudflare Worker

### ۳.۱ گرفتن کد و نصب وابستگی‌ها

```bash
git clone https://gitee.com/realumino/lessv.git
cd lessv
npm install
npm --prefix frontend install
```

### ۳.۲ ساخت پیکربندی محلی wrangler

```bash
cp wrangler.example.jsonc wrangler.jsonc
```

در `wrangler.jsonc` مقدار `routes` را به میزبان پنل خود تغییر دهید:

```jsonc
"routes": [{ "pattern": "cp.example.com", "custom_domain": true }],
```

قالب از قبل D1، Workflow، cron روزانه و دارایی‌های SPA را می‌بندد.
`workers_dev: false` و `preview_urls: false` را حفظ کنید: پنل باید دقیقاً یک
میزبان عمومی داشته باشد، وگرنه Cloudflare Access قابل دور زدن است.
`wrangler.jsonc` میزبان واقعی و شناسهٔ D1 را دارد که پس از اولین استقرار
نوشته می‌شود، بنابراین در gitignore است.

### ۳.۳ تولید کلید مهر

```bash
node -e "console.log('KEY_SECRET=' + require('node:crypto').randomBytes(32).toString('base64'))"
```

آن را در `.env.production` بنویسید (هرگز commit نکنید):

```dotenv
KEY_SECRET=<base64-of-32-random-bytes>
```

```bash
chmod 600 .env.production
```

- `KEY_SECRET` کلید AES-256-GCM است که کلیدهای خصوصی REALITY، گواهی‌ها و
  حساب ACME را در پایگاه داده مهر می‌کند. **قابل چرخش نیست**: با چرخش آن همهٔ
  کلیدهای ذخیره‌شده ناخوانا می‌شوند. یک‌بار تولید و به‌صورت آفلاین پشتیبان
  بگیرید. تنها راز زمان استقرار که برای این نسخه مانده همین است.
- شناسه‌های مدیریتی راز نیستند، سطرند: نخستین کلید را **بعد از اولین استقرار**
  با `node scripts/admin_key.mjs create --label operator-<yyyy-mm>
  --out .env.admin` بسازید (`--out` فقط مسیر را چاپ می‌کند و توکن را در فایل
  0600 می‌نویسد؛ بدون آن توکن یک‌بار در ترمینال دیده می‌شود). کلیدهای بعدی در
  پنل (Users → Admin keys) ساخته و باطل می‌شوند. هر کلید معادل root است و
  وقتی همه باطل شوند همین اسکریپت تنها راه بازگشت است.
- برای توسعهٔ محلی از `.dev.vars` و برای تولید از `.env.production` استفاده
  کنید؛ هرگز یک مقدار را دوباره به کار نبرید.

### ۳.۴ ساخت توکن DNS API

داشبورد Cloudflare → My Profile → API Tokens → Create Token → Custom token:

- Permissions: `Zone → DNS → Edit` و `Zone → Zone → Read`
- Zone Resources: Include → Specific zone → همان zone ای که نام‌های گواهی
  در آن هستند

توکن را جای مطمئنی نگه دارید. پس از اولین استقرار در پنل
**Certificates → DNS credentials** آن را بچسبانید: **Verify** (تعداد zone را
نشان می‌دهد) → **Save** → **Enable**. Worker فقط سطرهای فعال را استفاده می‌کند؛
اگر هیچ سطر فعالی نباشد، هر صدور با `no DNS credential configured` شکست
می‌خورد. برای هر حساب Cloudflare یک توکن فعال کنید؛ هر دامنهٔ گواهی با توکن
فعالی که zone آن را می‌خواند انجام می‌شود. این توکن رکوردهای TXT
`_acme-challenge` را می‌سازد و پاک می‌کند و zoneها را فهرست می‌کند؛ با
اعتبارنامهٔ `wrangler login` یکی نیست.

### ۳.۵ استقرار

```bash
npm run deploy -- --secrets-file .env.production
```

`npm run deploy` به ترتیب: SPA را می‌سازد → `wrangler deploy` (بار اول D1 را
می‌سازد و شناسه‌اش را می‌نویسد و Custom Domain را متصل می‌کند) → migrationهای
D1 راه دور را اعمال می‌کند → `https://<میزبان-پنل>/api/health` باید 200
بدهد. اولین استقرار فقط می‌تواند رازها را از `--secrets-file` بگیرد، چون
`wrangler secret put` به Worker ای که هنوز وجود ندارد دسترسی ندارد.

### ۳.۶ بررسی

```bash
curl -fsS https://cp.example.com/api/health
# {"status":"ok"}

npx wrangler deployments list
npx wrangler workflows list
```

`https://cp.example.com/admin` را باز کنید و کلید مدیریتی ساخته‌شده در ۳.۳ را
بچسبانید (یا هر کلیدی از Users → Admin keys). باز شدن صفحه فقط یعنی SPA سرو
می‌شود؛ فهرست شدن گره‌ها یعنی D1 و API مدیریت کار می‌کنند.

### ۳.۷ ارتقا، بازگشت و تغییر رازها

```bash
git pull
npm install
npm --prefix frontend install
npm run deploy -- --secrets-file .env.production
```

- بازگشت کد: `npx wrangler rollback`. D1 را برنمی‌گرداند؛ migrationها باید
  سازگار با نسخهٔ قبل بمانند.
- تنها راز زمان استقرار `KEY_SECRET` است و چرخانده نمی‌شود.
- افزودن یا حذف یک مدیر، صدور یا باطل کردن یک کلید در پنل است (یا
  `node scripts/admin_key.mjs`)، و توکن‌های DNS سطرهایی هستند که در
  **Certificates → DNS credentials** ذخیره و فعال می‌شوند — نه استقرار، نه
  به‌روزرسانی تک‌تک مرورگرها و اسکریپت‌ها. اگر هیچ کلید سالمی نماند، پنل باز
  نمی‌شود و `node scripts/admin_key.mjs create` تنها راه بازگشت است.
- بررسی ساخت محلی: `npm run deploy -- --dry-run` (بدون ابر).

## ۴. Cloudflare Access (توصیه‌شده)

Cloudflare Access یک لایهٔ هویت در لبهٔ Cloudflare اضافه می‌کند. این لایه
**جایگزین** کلید مدیریتی نیست: Worker همچنان کلید Bearer می‌خواهد؛ Access فقط
جلوی رسیدن درخواست‌های تأییدنشده به Worker را می‌گیرد. ابتدا Worker را مستقر
کنید، بعد Access را فعال کنید، چون اسکریپت استقرار و cloud-init هر دو به
`/api/health` نیاز دارند.

### ۴.۱ چه چیزی محافظت شود و چه چیزی نه

| مسیر | پشت Access؟ | دلیل |
|---|---|---|
| `/admin*` | **بله** | SPA مدیریت و دارایی‌های ایستا؛ فقط انسان وارد می‌شود |
| `/api/admin*` | **بله** | API مدیریت؛ مرورگر از نشست Access و اسکریپت از service token استفاده می‌کند |
| `/api/node/*` | **نه** | سرور گره فقط Bearer token می‌فرستد و Access را نمی‌فهمد؛ محافظت یعنی قطع همهٔ گره‌ها |
| `/sub/*` | **نه** | کلاینت‌های اشتراک (v2rayN، Clash، Shadowrocket و…) Access را انجام نمی‌دهند؛ محافظت یعنی قطع همهٔ اشتراک‌ها |
| `/api/health` | **نه** | اسکریپت استقرار و cloud-init برای بررسی دسترسی از آن استفاده می‌کنند؛ بدنه فقط یک ثابت است |
| میزبان گره `:443` | **موضوعیت ندارد** | رکورد A گره DNS only است و ترافیک از Cloudflare نمی‌گذرد؛ فایروال گره فقط TCP 80/443، UDP 443 و ICMP echo را باز می‌کند |

اگر Access مسیر `/api/health` را ببندد، بررسی نهایی `npm run deploy` و حلقهٔ انتظار cloud-init هر دو شکست می‌خورند؛ آن را عمومی نگه دارید.

روش زیر یک برنامهٔ کل میزبان برای سطح مدیریت و برنامه‌های Bypass برای سه مسیر عمومی می‌سازد؛ جدول بالا نتیجهٔ نهایی است.

قاعده: **فقط سطح مدیریت را محافظت کنید**. سطح گره، اشتراک و سلامت عمومی
می‌مانند؛ هر کدام اعتبارنامهٔ خود را دارند (توکن گره، توکن اشتراک، یا هیچ).

### ۴.۲ ساخت یک برنامهٔ Access برای کل میزبان

برای `/admin` و `/api/admin` دو برنامهٔ Access جدا نسازید: دو برنامه دو توکن
برنامه صادر می‌کنند و درخواست‌های API از SPA ممکن است دوباره به چالش بیفتند.
یک برنامه برای کل میزبان بسازید تا هر دو یک نشست Access داشته باشند.

Zero Trust → Access controls → Applications → Create new application →
**Self-hosted and private** → Add public hostname:

- Domain: `cp.example.com`
- Path: **خالی** (کل میزبان محافظت می‌شود؛ نشانی برنامه
  `https://cp.example.com` است)
- Session Duration: مثلاً ۲۴ ساعت
- Identity providers: One-time PIN (پیش‌فرض) یا SSO خودتان
- Policy: Action `Allow`، Include `Emails` → نشانی شما

سیاست Service Auth را در گام ۴.۴ به همین برنامه اضافه کنید.

### ۴.۳ ساخت برنامه‌های Bypass برای مسیرهای عمومی

برای هر مسیری که باید عمومی بماند، یک برنامهٔ Self-hosted and private دیگر با
همان Domain، مسیر زیر و سیاست Action `Bypass`، Include `Everyone` بسازید.

| Path | نشانی برنامه |
|---|---|
| `sub/*` | `https://cp.example.com/sub/*` |
| `api/node/*` | `https://cp.example.com/api/node/*` |
| `api/health` | `https://cp.example.com/api/health` |

مسیرهای مشخص‌تر بر برنامهٔ کل میزبان اولویت دارند؛ `Bypass` یعنی این مسیر
ورود نمی‌خواهد. به برنامه‌های Bypass سیاست `Allow` اضافه نکنید و برای
`/admin` یا `/api/admin` برنامهٔ Bypass نسازید. اگر Bypass مربوط به
`/api/health` جا بیفتد، بررسی استقرار و cloud-init هر دو شکست می‌خورند.

### ۴.۴ ساخت service token برای اسکریپت‌ها

Zero Trust → Access controls → Service credentials → Service tokens → Create:

1. نامی بدهید (مثلاً `vela-ops`) و **Client ID** و **Client Secret** را
   کپی کنید (secret فقط یک‌بار نشان داده می‌شود).
2. به **برنامهٔ کل میزبان** برگردید (نه برنامهٔ Bypass) و سیاستی اضافه کنید:
   Action `Service Auth`، Include `Service Token` → همان توکن.
3. اسکریپت‌ها هم هدرهای Access و هم Bearer Worker را می‌فرستند:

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

مرورگر این هدرها را دستی نمی‌فرستد؛ کوکی Access این کار را می‌کند. service
token یک اعتبارنامهٔ بلندمدت است: آن را در مدیر رمز یا فایل 0600 نگه دارید،
نه در مخزن، تاریخچهٔ شل یا گزارش‌ها. در صورت افشا، در Access آن را بچرخانید.

### ۴.۵ بررسی مرز Access

```bash
# باید 200 باشد، نه هدایت به ورود Access
curl -i https://cp.example.com/api/health

# باید محتوای اشتراک (یا 200 خالی) باشد، نه Access
curl -i https://cp.example.com/sub/<token>

# باید 401 JSON خود Worker را بدهد، نه صفحهٔ ورود Access
curl -i -X POST https://cp.example.com/api/node/enroll

# API مدیریت: فقط کلید مدیریتی را Access می‌گیرد؛ با هر دو اعتبارنامه 200
curl -i -H "Authorization: Bearer $ADMIN_KEY" https://cp.example.com/api/admin/nodes
```

نکته‌ها:

- Access فقط در لبهٔ Cloudflare اثر دارد؛ `npm run dev` روی پورت محلی 8787
  محافظت‌شده نیست.
- اگر `workers.dev`، preview URL یا مسیر دیگری وجود داشته باشد، Access دور
  زده می‌شود. قالب آن‌ها را خاموش کرده؛ روشنشان نکنید.
- Access جای کلید مدیریتی را نمی‌گیرد؛ دو دروازهٔ مستقل‌اند.
- از `Bypass` فقط برای سه مسیر عمومی (`/sub/*`، `/api/node/*`،
  `/api/health`) استفاده کنید؛ هرگز برای `/admin` یا `/api/admin` Bypass
  نسازید—سطح مدیریت بی‌محافظت می‌شود.
- میزبان گره از Cloudflare عبور نمی‌کند، پس Access از آن محافظت نمی‌کند.
  امنیت گره یعنی فایروال حداقلی (TCP 80/443، UDP 443، ICMP echo)، بدون SSH
  با رمز، و به‌روزرسانی هفتگی بسته‌های میزبان.

## ۵. افزودن گره

### ۵.۱ ساخت ردیف گره و توکن

پنل: **Nodes → Add node**. شناسه باید ۱ تا ۳۲ حرف کوچک یا رقم باشد (مثلاً
`node1`)؛ برچسب آزاد است. پس از ساخت، **Domain** گره را به
`node1.example.com` تغییر دهید و ذخیره کنید—این دامنه در `serverNames` مربوط
به REALITY و همهٔ پیوندهای اشتراک استفاده می‌شود.

در صفحهٔ گره، **Re-generate token** (برای اولین توکن هم همین) → تأیید → توکن
را از پنجره کپی کنید. پنل فقط هش را ذخیره می‌کند و متن اصلی یک‌بار نشان داده
می‌شود. بستن پنجره یعنی از دست رفتن آن؛ توکن جدید بسازید (توکن قبلی فوراً
بی‌اعتبار می‌شود).

معادل API:

```bash
ADMIN_KEY=$(grep '^ADMIN_KEY=' .env.admin | cut -d= -f2-)
CP=https://cp.example.com

curl -sS -H "Authorization: Bearer $ADMIN_KEY" -H 'Content-Type: application/json' \
  -d '{"id":"node1","label":"First node","address":"node1.example.com"}' \
  $CP/api/admin/nodes

curl -sS -X POST -H "Authorization: Bearer $ADMIN_KEY" \
  $CP/api/admin/nodes/node1/token
```

اول DNS را بسازید: رکورد A برای `node1.example.com` به IP گره،
**فقط DNS** (ابر خاکستری). REALITY و nginx هر دو به 443 مستقیم نیاز دارند؛
رکوردی که از Cloudflare عبور کند تونل را خراب می‌کند.

### ۵.۲ گرفتن تصویر و اجرای کانتینر

میزبان فقط Docker با افزونهٔ compose و خود تصویر را لازم دارد؛ بقیه داخل
کانتینر است.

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

# enroll یک‌باره: توکن از stdin می‌آید، نه از فهرست آرگومان‌ها
printf '%s\n' '<paste node token>' | docker run --rm -i \
  --entrypoint "$BINARY" -v vela-etc:/etc/vela "$IMAGE" \
  enroll --cp https://cp.example.com --node node1 \
  --nginx-conf-path /etc/nginx/http.d/vela-decoy.conf

docker compose -f /etc/vela/compose.yaml up -d
```

فقط سه پورت منتشر می‌شود (TCP 80/443 و UDP 443) و چیز دیگری لازم نیست باز شود.
`vela-etc` هویت و درخت گواهی را دارد؛ `vela-state` فایل وضعیت، پیکربندی زنده و geodata را.
از دست دادن `vela-etc` یعنی enroll دوباره؛ از دست دادن `vela-state` فقط یک
همگام‌سازی هزینه دارد. گزارش‌ها:

```bash
docker compose -f /etc/vela/compose.yaml ps
docker compose -f /etc/vela/compose.yaml logs -n 50
```

ارتقا: tag را در فایل compose عوض کنید و `docker compose up -d` بزنید، یا
یک به‌روزرسان از نوع watchtower این کار را بکند. تصویر هسته، nginx و سرور را
با خود دارد، پس ارتقا هر سه را عوض می‌کند؛ فایلی که دستی داخل کانتینر عوض
شده باشد در بازسازی بعدی ناپدید می‌شود و این عمدی است. geodata همچنان از پنل
(**Maintenance → Refresh Geodata**) تازه می‌شود.

### ۵.۳ روش ب: cloud-init

پنل خود cloud-config را می‌سازد: سندی یک‌بارمصرف برای Alpine 3.22+ / OpenRC با
cloud-init که نیازی به ویرایش ندارد. سقف‌های BBR و fd را بالا می‌برد، Docker و
nftables را نصب می‌کند (فقط TCP 80/443، UDP 443 و ICMP echo)، sshd را غیرفعال و
حذف می‌کند، فایل compose را می‌نویسد، یک‌بار enroll می‌کند و سرویس را بالا می‌آورد.
بسته‌های میزبان با وظیفهٔ هفتگی که همین سند می‌نویسد به‌روز می‌شوند؛ تصویر گره فقط
از پنل تغییر می‌کند. پس از اولین بوت، گره SSH ندارد؛ مدیریت از پنل است. گرهٔ خراب
را immutable بدانید: نابود و بازسازی کنید.

مراحل:

1. طبق ۵.۱ گره، Domain و DNS را بسازید.
2. توکن را بسازید (۵.۱). پنجره، cloud-config آماده را کنار توکن نشان می‌دهد —
   شناسهٔ گره، نشانی پنل، تصویر و entrypoint از پیش پر شده‌اند و توکن فقط
   همان‌جا یک‌بار دیده می‌شود. آن را کپی کنید.
3. در ارائه‌دهندهٔ VPS یک نمونهٔ Alpine 3.22+ بسازید و فایل را به‌عنوان
   **user-data** بدهید. در فایروال ارائه‌دهنده ورودی TCP 80/443، UDP 443 و
   ICMP echo را باز کنید (22 لازم نیست؛ قالب sshd را غیرفعال می‌کند).
4. منتظر اولین بوت بمانید. موفقیت یعنی پنل `Health: healthy` و رسیدن
   `Applied` به `Desired` را نشان دهد. در شکست،
   `/var/log/cloud-init-output.log` را از کنسول ارائه‌دهنده بخوانید.
5. بوت اولِ شکست‌خورده را درجا تعمیر نکنید: نمونه را نابود و با شناسه و توکن
   جدید بازسازی کنید. cloud-init یک‌بار اجرا می‌شود.

نکتهٔ امنیتی: توکن در user-data است و متادیتای ارائه‌دهنده آن را نگه می‌دارد.
قالب `/root/vela.env` و فایل‌های bootstrap را روی میزبان پاک می‌کند، ولی
رکورد سمت ارائه‌دهنده را نمی‌تواند پاک کند. فقط روی ارائه‌دهندهٔ مورد اعتماد
استفاده کنید؛ ابطال با حذف ردیف گره در پنل است (توکن فوراً بی‌اعتبار می‌شود).
user-data رندرشده را هرگز commit نکنید.

این قالب مخصوص Alpine/OpenRC است. روی هر توزیع دیگری Docker را خودتان نصب
کنید و ۵.۲ را دنبال کنید؛ اسکریپت‌های OpenRC را روی میزبان systemd نگذارید.

### ۵.۴ نوشتن اولین پیکربندی هستهٔ ابزار هدایت ترافیک

صفحهٔ گره → **Configuration**:

1. **Base config** → تأیید. ویرایشگر اسکلت را می‌گیرد: `inbounds: []`، یک
   outbound سیاه‌چاله `BLOCK`، routing خالی.
2. **Presets → REALITY inbound → Apply**. پیش‌فرض‌ها از Domain گره و سوکت
   فریبنده می‌آیند:
   - گوش دادن روی 443؛
   - `dest=/dev/shm/lessv-decoy.sock`؛
   - `serverNames=[node1.example.com]`؛
   - `shortId` تصادفی ۸ رقم هگز؛
   - کنترل جریان vision؛
   - `privateKey` خالی؛ پنل هنگام رندر آن را می‌سازد و تزریق می‌کند، پس کلید
     خصوصی هرگز در فرانت‌اند دیده نمی‌شود.
3. JSON ادغام‌شده را بررسی و **Save config** را بزنید. preset خودش ذخیره
   نمی‌شود. فهرست presetها یک outbound WARP و قواعد مسدودسازی
   `geoip:`/`geosite:` هم دارد؛ آن‌ها هم فقط در ویرایشگر ادغام می‌شوند و ذخیرهٔ
   دستی می‌خواهند.

حدود ۶۰ ثانیه بعد، `GET /api/admin/nodes/node1/sync` (یا صفحهٔ گره) باید
`applied_hash == desired_hash` و `health=ok` را نشان دهد. پیکربندی نامعتبر،
پیکربندی سالم قبلی را نگه می‌دارد و خطا را در `last_error` می‌نویسد که پنل
نشان می‌دهد.

برای خروجی‌های بیشتر، outbound اضافه کنید (`freedom` مستقیم است؛ preset WARP
یک masque (CONNECT-IP روی HTTP/3؛ نیازمند Xray 26.10.21 یا جدیدتر) می‌سازد؛ بقیه خروجی بالادست‌اند)، سپس به کاربران اختصاص دهید. `BLOCK`
مسیر پیش‌فرض ترافیک بی‌تطبیق است و هرگز به کاربر داده نمی‌شود. ذخیرهٔ پیکربندی
هر inbound/outbound را در رجیستری ثبت می‌کند؛ تغییر tag دسترسی کاربران،
کلیدهای REALITY و variantهای پیوند را حفظ می‌کند.

`/var/lib/vela/config.json` را روی گره دستی ویرایش نکنید. پنل تنها منبع
حقیقت است؛ کشیدن بعدی فایل را بازنویسی می‌کند.

### ۵.۵ صدور و تخصیص گواهی

نام میزبان گره باید در `serverNames` باشد و گواهی به گره تخصیص یابد تا nginx
بتواند آن را سرو کند.

1. پنل **Certificates → Add domain**: zone را انتخاب کنید (معمولاً خودکار)،
   `node1.example.com` را وارد کنید؛ در صورت نیاز include wildcard را
   بزنید. Create.
2. **Test issue**: کل جریان ACME/DNS-01 را اجرا می‌کند ولی فقط اشاره‌گر current
   محیط staging را عوض می‌کند، نه تولید را. برای بررسی DNS و CAA بدون مصرف
   سهمیهٔ تولید.
3. پس از موفقیت، **Issue** و در تأیید، دامنهٔ دقیق را تایپ کنید. Let's
   Encrypt تولید هفته‌ای ۵ گواهی برای هر دامنه می‌دهد؛ در حلقه دوباره تلاش
   نکنید.
4. تب **Certificates** صفحهٔ گره: `node1.example.com` را تیک بزنید، محیط
   **Production** (پیش‌فرض) را انتخاب و **Save assignment** را بزنید.
5. منتظر کشیدن بمانید: پنل `cert_synced_at` و `nginx_ok=1` را نشان می‌دهد.
   گره گواهی را در `/etc/vela/certs/<domain path>/current/` می‌نویسد،
   پیکربندی فریبندهٔ nginx را می‌سازد، `nginx -t` و reload می‌کند. هستهٔ ابزار
   هدایت ترافیک راه‌اندازی مجدد نمی‌شود.

بررسی:

```bash
curl -I http://node1.example.com     # 301 به https
curl -I https://node1.example.com    # 200، گواهی معتبر (بدون -k)
```

با staging، کلاینت آزمایشی باید ریشهٔ staging را trust کند؛ گواهی staging
تمدید نمی‌شود و بعد از ۷ روز پاک می‌شود. گواهی تولید با cron روزانهٔ 03:17
UTC خودکار تمدید می‌شود و گره بدون تخصیص دوباره پیروی می‌کند.

### ۵.۶ ساخت کاربر، صدور اشتراک، بررسی کلاینت

1. **Users → Add user**: نام کاربری، وضعیت، انقضای اختیاری؛ در **Access by
   node** گره را انتخاب و inbound/outboundهای مجاز را تیک بزنید؛ **Create
   user**. `BLOCK` در فهرست خروجی‌ها نمی‌آید.
2. منتظر `applied_hash == desired_hash` بمانید (heartbeat بعدی + apply).
3. در فهرست کاربران **Share** → **Subscription → Generate**:

   ```
   https://cp.example.com/sub/<token>
   ```

   این URL یک capability bearer است: هر کس آن را داشته باشد اشتراک را
   می‌گیرد. در صورت افشا، روی همان کارت **Rotate** را بزنید؛ URL قبلی فوراً
   بی‌اعتبار می‌شود.
4. وارد کردن:
   - v2rayN / NekoBox / Shadowrocket / Hiddify: URL را وارد کنید و فهرست
     base64 VLESS را بگیرید؛
   - Clash Verge / FlClash / mihomo: user-agent شامل
     `clash`/`mihomo`/`stash` پروفایل mihomo می‌گیرد؛ `?target=clash` آن را
     مجبور می‌کند؛
   - `?target=uri` فهرست VLESS را مجبور می‌کند.

   **Names → Subscription title** یک نام نمایشی به پروفایل می‌دهد (مثلاً
   `Vela · {username}`؛ فیلدها `{username}`، `{status}`). این نام در هدر
   `profile-title: base64:…` می‌آید که v2rayN و Clash Verge نشان می‌دهند؛
   خالی گذاشتن آن هیچ هدری نمی‌فرستد و پاسخ دقیقاً مثل قبل می‌ماند.
5. آزمون از سمت کلاینت:

   ```bash
   curl https://api.ipify.org        # باید IP خروجی گره را بدهد
   curl https://node1.example.com/   # باید 200 با گواهی معتبر باشد
   ```

   داخل و بیرون تونل همان گواهی `tlsserver` دیده می‌شود: REALITY ترافیک غیر
   REALITY را به سایت فریبندهٔ nginx می‌فرستد. مرورگر باید کارت سبز
   "Your Connection is secure" را با IP خروجی بازدیدکننده نشان دهد.

تب **Links** صفحهٔ گره پیوندهای موجود را به‌ازای هر endpoint فهرست می‌کند؛
variantهای اضافی همان inbound (CDN، پورت دیگر، SNI متفاوت) فقط پارامترهای URI
را عوض می‌کنند و هرگز وارد پیکربندی زمان اجرا نمی‌شوند. گرهٔ بدون Domain هیچ
پیوندی نمی‌سازد.

صفحهٔ **Names** همهٔ پیوندهای تولیدشده را با یک رشتهٔ قالب نام‌گذاری می‌کند
(پیش‌فرض `{node} · {subject} → {outbound}`؛ فیلدها: `{node}`، `{node_id}`،
`{inbound}`، `{inbound_tag}`، `{link}`، `{link_id}`، `{outbound}`،
`{outbound_tag}`، `{subject}`، `{protocol}`). برای یک ترکیب می‌توان در همان
صفحه نام جدا گذاشت و آن نام بر قالب اولویت دارد. تغییر نام فقط پیوندهایی را
که کلاینت وارد می‌کند عوض می‌کند و گره دوباره رندر نمی‌شود.

## ۶. عملیات و عیب‌یابی

| نشانه | اول بررسی کنید | رفع |
|---|---|---|
| گره هرگز ظاهر نمی‌شود | DNS فقط DNS باشد؛ انتشار TCP 80/443 و UDP 443؛ خروجی 80/443 و رجیستری؛ توکن کامل؛ ساعت میزبان | شبکه را درست کنید یا توکن جدید بسازید؛ `docker compose -f /etc/vela/compose.yaml logs -n 50` |
| گره هست ولی `health` درست نیست | `last_error`، `applied_hash` در برابر `desired_hash` | گزارش گره (گره پیش از اعمال، پیکربندی را بررسی می‌کند) |
| پیکربندی ذخیره شد ولی اعمال نشد | اعتبار JSON؛ خالی بودن `privateKey`؛ پوشش `serverNames` | درست کنید و Save؛ گره پیکربندی سالم قبلی را نگه می‌دارد |
| `nginx_ok=0` | `nginx_error` | کتابخانهٔ TLS سایت فریبنده داخل تصویر است؛ tag اجراشده را بررسی و تصویر را بازسازی کنید |
| صدور گواهی شکست می‌خورد | phase/error در `issue_runs`؛ دامنهٔ zone توکن DNS؛ CAA؛ سهمیهٔ LE | اول Test issue؛ شکست تولید را در حلقه تکرار نکنید |
| گره گواهی نمی‌گیرد | تیک تخصیص؛ محیط درست؛ گیر کردن `cert_etag` | assignment را دوباره ذخیره کنید؛ ETag manifest را مقایسه کنید |
| اشتراک خالی است | کاربر disabled/منقضی؛ نبود دسترسی inbound/outbound؛ نبود address گره | دسترسی یا وضعیت را درست کنید؛ بدنهٔ خالی 200 است نه 404 |
| Clash وصل می‌شود ولی صفحهٔ وب باز نمی‌شود | پشتیبانی کلاینت از REALITY + `support-x25519mlkem768`؛ fingerprint کروم | از پروفایل mihomo تولیدشده استفاده کنید؛ URI را دستی تغییر ندهید |
| preset WARP خطای 502 | دسترسی به API ثبت WARP | دوباره تلاش کنید؛ پنل هرگز پیکربندی نیمه‌کاره نمی‌نویسد |

نگهداری گره:

- **Refresh Geodata**: نسخهٔ full `geoip.dat`/`geosite.dat` را از
  انتشار rules-dat بالادست می‌گیرد، بررسی و هستهٔ ابزار هدایت ترافیک را
  restart می‌کند. بار اول بی‌قید نصب می‌شود، بعد تا وقتی پیکربندی `geoip:`/`geosite:` دارد هر ۷ روز.
- وضعیت این کار در header گره و در `actions` مسیر
  `GET /api/admin/nodes/<id>/sync` دیده می‌شود.
- **هسته از پنل به‌روز نمی‌شود**: هسته داخل تصویر است؛ ارتقا یعنی عوض کردن
  تصویر (۵.۲).

حذف گره: **Delete** توکن، پیکربندی، دسترسی کاربران، رجیستری endpoint، کلیدهای
REALITY و تخصیص گواهی آن گره را حذف می‌کند. دامنه‌های گواهی و تاریخچهٔ صدور
در سطح دامنه‌اند و دست‌نخورده می‌مانند. ماشین آخرین پیکربندی را ادامه می‌دهد؛
جداگانه نابودش کنید. تولید دوبارهٔ توکن، توکن قبلی را فوراً بی‌اعتبار می‌کند؛
گرهٔ موجود باید `node.toml` را به‌روز کند تا دوباره وصل شود.

پشتیبان: حداقل `KEY_SECRET`، `.env.production` و D1 (export یا
point-in-time restore در داشبورد). D1 هم وضعیت و هم محصول گواهی را دارد.
بدون `KEY_SECRET`، کلیدهای خصوصی REALITY/گواهی/ACME قابل رمزگشایی نیستند.
گواهی‌ها را می‌توان دوباره صادر کرد؛ کلیدهای خصوصی را نه.

## ۷. مرزهای امنیتی و محدودیت‌های شناخته‌شده

- هر کلید مدیریتی ذخیره‌شده معادل root است؛ اسکریپت راه شروع و بازیابی است.
  Cloudflare Access دروازهٔ اضافی است، نه
  جایگزین.
- `KEY_SECRET` قابل چرخش نیست. چرخش آن همهٔ کلیدهای گره، گواهی و حساب ACME
  را ناخوانا می‌کند.
- توکن گره فقط هش ذخیره می‌شود و یک‌بار نمایش داده می‌شود؛ فایل توکن داخل
  جلد `vela-etc` (`/etc/vela/node.toml`) باید 0600 بماند.
- URL اشتراک یک اعتبارنامهٔ capability است؛ افشای آن یعنی دادن اشتراک آن
  کاربر. سریع Rotate کنید.
- cloud-init توکن را در user-data و متادیتای ارائه‌دهنده می‌گذارد؛ از
  ارائه‌دهندهٔ نامطمئن استفاده نکنید.
- `expire` فقط صلاحیت اشتراک را تغییر می‌دهد (کاربر منقضی اشتراک خالی
  می‌گیرد)؛ `status=disabled` کاربر را از پیکربندی هستهٔ ابزار هدایت
  ترافیک حذف می‌کند.
- اشتراک Clash فقط `proxies`، یک گروه `SELECT` و قاعدهٔ `MATCH` دارد.
  مسیریابی مقصد را در کلاینت اضافه کنید.
- اگر از کلید خصوصی REALITY نتوان کلید عمومی گرفت (مثلاً placeholder در
  پیکربندی مانده باشد)، پیوند `pbk` ندارد و handshake کامل نمی‌شود.
- حذف گره پیکربندی اعمال‌شده روی ماشین را پاک نمی‌کند؛ میزبان را جداگانه
  از رده خارج کنید.
- پیکربندی فریبنده و `index.html` توسط سرور ساخته/مدیریت می‌شوند. حذف نشانگر
  از `index.html` آن را سفارشی می‌کند، ولی ارتقای تصویر صفحه‌های
  اصلاح‌نشده را تازه می‌کند.
- سایت فریبنده TLS 1.3 + `X25519MLKEM768:X25519` است و بازگشت غیر PQ ندارد؛
  این تنها جایی که تنظیم می‌شود خود تصویر است.
- `X-Vela-Server` هدر هویت سرور است (نام قدیمی `X-Lessv-Node` هم پذیرفته
  می‌شود) و `/dev/shm/lessv-decoy.sock` همان `dest` REALITY است: هر دو مقدار
  ثابت پروتکل‌اند، نه نام محصول.
- `BLOCK` باید بزرگ باشد؛ `block` کوچک به‌عنوان خروجی قابل مسیریابی رفتار
  می‌کند.
- ثبت WARP از API اپ Cloudflare استفاده می‌کند؛ شکست 502 می‌دهد و هرگز
  پیکربندی نیمه نمی‌نویسد. هر پیش‌نمایش preset یک دستگاه تازه ثبت می‌کند و
  پنل هیچ اعتبارنامهٔ دستگاهی نگه نمی‌دارد.
- GeoIP از نسخهٔ full rules-dat استفاده می‌کند؛ نسخهٔ lite برای `geoip:`
  هر منطقه‌ای کافی نیست.
- گواهی staging تمدید نمی‌شود و بعد از ۷ روز پاک می‌شود؛ گرهٔ آزمایشی
  بلندمدت باید دوباره Test issue بگیرد.
- این راهنما پروتکل ۳ و تصویر `vela-server` را توصیف می‌کند؛ tagهای فعلی
  تصویر را در مخزن سرور ببینید.

## ۸. مطالعهٔ بیشتر

- پروتکل گره ↔ پنل: [`docs/PROTOCOL.md`](docs/PROTOCOL.md)
- گواهی، nginx و رفع خرابی: [`docs/OPERATIONS.md`](docs/OPERATIONS.md)
- معماری، توسعه، آزمون و انتشار: [`docs/dev/`](docs/dev/README.md)
