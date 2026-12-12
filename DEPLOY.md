# راهنمای جامع استقرار و معماری دو-سروره «آرت‌گشت» (Anti-Gallery)

> [!NOTE]
> این راهنما سه سناریوی رسمی استقرار را پوشش می‌دهد:
> 1. **حالت عادی (Normal):** Push به `main` ← GitHub Actions روی فرانکفورت (`artgasht.com`) دیپلوی می‌کند ← آینه‌ی ایران (`artgasht.ir`) هر ۵ دقیقه داده و کد جدید را خودکار Pull می‌کند.
> 2. **قطعی GitHub (Fallback):** استقرار مستقیم از لپ‌تاپ با `scripts/deploy.ps1` (همین منطق Health-check و Rollback).
> 3. **قطعی اینترنت بین‌الملل (International Shutdown):** استقرار آینه با ایمیج کش‌شده (`-SkipBuild`)، فعال‌سازی حالت `STANDALONE` روی ایران و `merge-back` پس از بازگشت اینترنت.

---

## ۱. مشخصات معماری و سرورها

* **سرور اصلی (PRIMARY — `artgasht.com`):** فرانکفورت، کاربر `deploy`، مسیر `/opt/artgasht`. منبع حقیقت داده‌ها، پنل مدیریت فعال، اسکرپر زنده فعال.
* **سرور آینه (MIRROR — `artgasht.ir`):** ایران، کاربر `deploy`، مسیر `/opt/artgasht`. فقط‌خواندنی (`ADMIN_ENABLED=false`, `SCRAPER_ENABLED=false`)، بدون نیاز به دسترسی Docker Hub یا npm.
* **همگام‌سازی کششی (Pull Model):** سرور ایران هر ۵ دقیقه با `scripts/sync-pull.sh` از فرانکفورت (با کلید SSH فقط‌خواندنی `rrsync -ro` و پین کردن کلید میزبان در `known_hosts` و اتصال مستقیم به IP، نه نام DNS) داده‌ها و فایل `release/artgasht.tar.gz` را می‌گیرد.

---

## ۲. راه‌اندازی اولیه سرور با یک اسکریپت (One-Time Bootstrap)

روی سرور جدید (فرانکفورت یا ایران) با کاربر `deploy` دارای `sudo` اجرا کنید:

```bash
mkdir -p ~/setup && cd ~/setup
curl -fsSL https://raw.githubusercontent.com/ped-84/anti-gallery/main/scripts/setup-server.sh -o setup-server.sh
sudo bash setup-server.sh
```

`setup-server.sh` به صورت خودکار Docker CE، Docker Compose، Caddy، Node.js، ساختار `/opt/artgasht/{data,data/uploads,data/backups,release,scripts}`، فایل لاگ `/var/log/artgasht-sync.log` و تایمرهای systemd را تنظیم می‌کند.

---

## ۳. امن‌سازی SSH و دسترسی فقط‌خواندنی بین ایران و فرانکفورت

سرور ایران **هرگز** نباید به `.env` یا کلیدهای فرانکفورت دسترسی داشته باشد و نباید از `root` یا نام DNS استفاده کند.

### الف) در سرور فرانکفورت (PRIMARY):
یک دایرکتوری export بسازید که **فقط** `data/` و `release/` را به صورت read-only bind-mount کند:

```bash
sudo mkdir -p /opt/artgasht/export/data /opt/artgasht/export/release
sudo mount --bind -o ro /opt/artgasht/data /opt/artgasht/export/data
sudo mount --bind -o ro /opt/artgasht/release /opt/artgasht/export/release
```

برای ماندگاری پس از ریبوت، این دو خط را به `/etc/fstab` اضافه کنید:
```fstab
/opt/artgasht/data     /opt/artgasht/export/data     none  bind,ro  0  0
/opt/artgasht/release  /opt/artgasht/export/release  none  bind,ro  0  0
```

سپس کلید عمومی اختصاصی سرور ایران (`/home/deploy/.ssh/id_ed25519.pub` از سرور ایران) را با محدودیت کامل `rrsync -ro` در `/home/deploy/.ssh/authorized_keys` فرانکفورت قرار دهید:

```text
from="<IRAN_IP>",command="/usr/bin/rrsync -ro /opt/artgasht/export",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding,no-user-rc ssh-ed25519 <IRAN_SYNC_PUBLIC_KEY> artgasht-iran-mirror-sync
```

> [!IMPORTANT]
> مسیر `rrsync` را با `command -v rrsync` بررسی کنید (در Ubuntu 24.04 معمولاً `/usr/bin/rrsync` است). با این خط، کلید ایران فقط از `<IRAN_IP>` پذیرفته می‌شود، پوسته (shell) ندارد و تنها قادر به خواندن `data/` و `release/` داخل `/opt/artgasht/export` است (هیچ دسترسی به `.env` یا نوشتن ندارد).

### ب) در سرور ایران (MIRROR):
۱. کلید اختصاصی ED25519 بسازید:
```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""
```
۲. کلید میزبان فرانکفورت را در `known_hosts` پین کنید (`StrictHostKeyChecking=yes`):
```bash
ssh-keyscan -H <FRANKFURT_IP> >> ~/.ssh/known_hosts
chmod 600 ~/.ssh/known_hosts
```
۳. فایل `/opt/artgasht/.env` را از روی `.env.example` بسازید و مقادیر زیر را تنظیم کنید (از IP مستقیم فرانکفورت استفاده کنید، نه DNS):
```env
SERVER_ROLE=mirror
DOMAIN=artgasht.ir
ADMIN_ENABLED=false
SCRAPER_ENABLED=false
PRIMARY_HOST=<FRANKFURT_IP>
PRIMARY_USER=deploy
PRIMARY_PORT=22
PRIMARY_KEY=/home/deploy/.ssh/id_ed25519
PRIMARY_KNOWN_HOSTS=/home/deploy/.ssh/known_hosts
PRIMARY_DATA_PATH=data
PRIMARY_RELEASE_PATH=release
```

---

## ۴. سناریوی ۱: استقرار عادی (Normal — Push to GitHub)

۱. تغییرات روی شاخه‌ی جدا توسعه داده شده و پس از سبز شدن `ci.yml` به `main` مرج می‌شوند.
۲. `.github/workflows/deploy.yml` به صورت خودکار:
   - تایپ‌چک و بیلد داکر (`node:22-alpine`) را انجام می‌دهد و `public/version.json` را با SHA کامیت مهر می‌زند.
   - ایمیج را به فرانکفورت منتقل و جایگزین می‌کند (`artgasht:previous` نگه داشته می‌شود).
   - اندپوینت `/health` را تا ۲ دقیقه چک می‌کند و در صورت شکست خودکار به `artgasht:previous` برمی‌گردد.
   - پس از موفقیت، آخرین رلیز را در `/opt/artgasht/release/artgasht.tar.gz` و `/opt/artgasht/release/VERSION` (`<sha> <APP_VERSION>`) ذخیره می‌کند (فقط آخرین رلیز نگه داشته می‌شود).
۳. سرور ایران هر ۵ دقیقه توسط `artgasht-sync.timer` اسکریپت `scripts/sync-pull.sh` را اجرا می‌کند:
   - `data/galleries.json` (با ادغام هوشمند `merge-galleries.cjs`) و `data/uploads/` را سینک می‌کند.
   - `release/VERSION` را با نسخه‌ی محلی مقایسه می‌کند؛ در صورت تغییر، `release/artgasht.tar.gz` را دانلود، `docker load` و `docker compose up -d --force-recreate` اجرا می‌کند، `/health` را تا ۲ دقیقه چک می‌کند و در صورت شکست به `artgasht:previous` برمی‌گردد.
   - همه‌ی رویدادها در `/var/log/artgasht-sync.log` ثبت شده و `runningVersion` و `lastSyncFromPrimary` در `/health` نمایش داده می‌شوند.

---

## ۵. سناریوی ۲: قطعی GitHub (Fallback با `scripts/deploy.ps1`)

وقتی GitHub یا GitHub Actions در دسترس نیست، استقرار مستقیم از روی لپ‌تاپ انجام می‌شود:

۱. فایل `deploy.config.example` را به `deploy.config` کپی کنید (این فایل در `.gitignore` است) و `<FRANKFURT_IP>` / `<IRAN_IP>` را با مسیر کلید `~/.ssh/id_ed25519` وارد کنید.
۲. در PowerShell اجرا کنید:
```powershell
.\scripts\deploy.ps1 -Target primary   # استقرار روی فرانکفورت (همچنین release/ را برای آینه به‌روز می‌کند)
.\scripts\deploy.ps1 -Target mirror    # استقرار مستقیم روی ایران
.\scripts\deploy.ps1 -Target all       # هر دو سرور
```

`deploy.ps1` با کاربر `deploy` و `ServerAliveInterval=15` متصل می‌شود، ایمیج را منتقل و لود می‌کند، `/health` را تا ۲ دقیقه چک می‌کند و در صورت شکست به `artgasht:previous` رول‌بک می‌کند.

---

## ۶. سناریوی ۳: قطعی اینترنت بین‌الملل (Standalone و Merge-Back)

در زمان قطعی اینترنت بین‌الملل (اتصال فقط داخلی از لپ‌تاپ به ایران):

### الف) دیپلوی کد روی آینه با اینترنت داخلی:
```powershell
.\scripts\deploy.ps1 -Target mirror -SkipBuild
```
سوئیچ `-SkipBuild` ایمیج کش‌شده‌ی `artgasht:latest` روی لپ‌تاپ را بدون تماس با Docker Hub یا npm به سرور ایران ارسال می‌کند (اگر `package.json` تغییر نکرده باشد، `docker build` هم از کش لایه‌های داکر بدون اینترنت بین‌الملل کار می‌کند).

### ب) فعال‌سازی حالت مستقل (`STANDALONE`) روی سرور ایران:
```bash
sudo /opt/artgasht/scripts/mirror-mode.sh standalone
```
این دستور فایل `/opt/artgasht/data/STANDALONE` را می‌سازد و تایمر `artgasht-sync.timer` را متوقف می‌کند تا:
- `sync-pull.sh` همگام‌سازی داده و کد را متوقف کند.
- پنل ادمین (`/<ADMIN_PATH>`) روی آینه موقتاً باز شود (در صورت تنظیم `ADMIN_PATH`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SECRET` در `.env`).

### ج) بازگشت به حالت عادی و ادغام پس از وصل اینترنت (`merge-back`):
پس از بازگشت ارتباط بین‌الملل، تغییرات اعمال‌شده روی آینه را با سرور اصلی ادغام کنید (این مرحله از کلید دسترسی نوشتن/لپ‌تاپ استفاده می‌کند، نه کلید فقط‌خواندنی `rrsync`):

```bash
sudo /opt/artgasht/scripts/mirror-mode.sh merge-back
```
یا در صورت نبود تغییر روی ایران، فقط حالت آینه را برگردانید:
```bash
sudo /opt/artgasht/scripts/mirror-mode.sh mirror
```

---

## ۷. قانون رمز عبور `.env` و چک‌لیست تست

> [!IMPORTANT]
> مقادیر `ADMIN_PATH`، `ADMIN_USERNAME`، `ADMIN_PASSWORD` (حداقل ۱۲ کاراکتر) و `ADMIN_SECRET` (حداقل ۱۶ کاراکتر) باید **صرفاً الفبانمایی (`[a-zA-Z0-9-]`)** و بدون کاراکترهای خاص (`$`, `!`, `&`, `"`) باشند تا `source .env` در اسکریپت‌های شل خطا ندهد.

```bash
curl -s https://artgasht.com/health | jq
curl -s https://artgasht.ir/health | jq
```
خروجی باید `status: "ok"`، `runningVersion` و (در آینه) `lastSyncFromPrimary`، `adminEnabled: false` و `scraperEnabled: false` را نشان دهد.

---

## ۸. دامنهٔ artgasht.ir تا آماده شدن سرور ایران (ریدایرکت موقت)

تا وقتی سرور آینه در ایران خریده و راه‌اندازی نشده، `artgasht.ir` و `www.artgasht.ir` با کد ۳۰۱ به `artgasht.com` می‌روند (همان مسیر و پارامترها). یک سایت در موتورهای جست‌وجو می‌ماند و canonical، sitemap و hreflang همه روی `artgasht.com` هستند.

۱. در پنل DNS دامنه (نیم‌سرورهای فعلی `ns1.hostiran.net` و `ns2.hostiran.net`)، رکورد A ریشهٔ `artgasht.ir` را روی `62.144.51.43` بگذار. رکورد `www` همان CNAME به ریشه بماند. در nic.ir کاری لازم نیست.
۲. وقتی `artgasht.ir` به این IP رسید، در GitHub Actions گردش‌کار «Add artgasht.ir redirect to Caddy» را دستی اجرا کن. این گردش‌کار اول DNS را چک می‌کند، بعد فقط یک بلوک به کانفیگ زندهٔ Caddy اضافه می‌کند (فایل را جایگزین نمی‌کند، چون این سرور سایت‌های دیگر را هم سرو می‌کند)، از آن نسخهٔ پشتیبان می‌گیرد، `caddy validate` می‌زند و reload می‌کند. اگر validate یا reload شکست بخورد، نسخهٔ پشتیبان برمی‌گردد. در آخر ریدایرکت را از بیرون چک می‌کند. دو بار اجرا شدنش ضرری ندارد.
۳. گواهی را Caddy خودش می‌گیرد؛ اگر چک آخر به‌خاطر گواهی قرمز شد، چند دقیقه بعد دوباره اجرا کن.

وقتی سرور ایران آماده شد: رکورد A را به IP سرور ایران عوض کن، روی آن سرور `Caddyfile.iran.example` را بگذار و بلوک `artgasht.ir` را از Caddy فرانکفورت (و از `Caddyfile` این مخزن) بردار.
