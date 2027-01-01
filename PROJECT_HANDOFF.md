# آرت‌گشت (Art Gasht / anti-gallery) — مستند مرجع پروژه

> v1.261: «گشت من» (first in the ready-tour buttons) brings back the visitor's own tour after a ready tour or shared link (`utils/myTour.ts`, `tourSource`). Editing a borrowed tour does not change «گشت من»; emptying it and adding two stops or more does. Order, travel mode and round trip come back with it (`scripts/e2e-my-tour.py`).
> v1.260: top search placeholder is short (no example) and `pe-16` is reserved only while there is text (`scripts/test-search-box.ts`).
> v1.259: phone header and «فهرست / نقشه و مسیر» tabs stay on screen (`overflow-x-clip` on the app root); the map tab scrolls to the map; scroll targets and focusable elements take `scroll-margin-top: var(--under-bars)` (never `scroll-padding` on `html`); the list tab restores the list position; on screens under 500px high only the tabs stay; route panel dropdowns are 15px / 44px; the desktop route column is not sticky. Test: `scripts/test-mobile-nav.ts`.
>
> v1.258: data fixes from the 11 Dey posters (`src/data/corrections.ts`): Friday hours of both Shirin spaces (16–20), title of the Ev show «امتداد یک امکان».
> v1.257: the visitor picks the visit day (today to 6 days on) and start hour (`src/utils/visit.ts`); closed days and opening/closing dates are judged on that day. Google Maps routes longer than 4 stops on a phone are handed over in parts. Exits to Neshan, Waze and Google Maps are counted (GA4 `route_exit`). A ready tour of a coming opening night moves the visit to that day (`dayWhenOpen`), and a shared link carries `day` and `hour`. The «رو به پایان» chip lists shows on now in their last five days (`closingShow`); the card badge says so too.

> v1.256: the sync also reads galleryinfo's «نمایشگاه‌های آینده» (`stat:'upcoming'`) and takes the shows opening within 7 days (`scripts/show-order.cjs`). An announced show never replaces a running one; it becomes current on its opening day. Announced shows are never listed as «on now»; «این هفته» moves to a coming batch two days before it (`latestOpeningScore`). Before this, an opening appeared only after it had started.
>
> v1.255: the route takes only galleries that are open today and have a current show (`src/utils/routeEligibility.ts`). The others are listed under the route with a reason and «با این حال در مسیر بگذار» (kept in `artgasht_route_anyway`, expires with the saved tour; GA4 event `route_anyway_added`). A show whose opening date is after today counts as not open yet. A shared link carries the put-back ids in `any=`.
> v1.254: route stops refresh when the server list arrives (`withFreshStops` in `src/utils/sharedLinks.ts`), so a saved tour no longer shows the shows frozen in the bundle.
> v1.253: the Instagram page is back, so the popup is on again (`INSTAGRAM_POPUP_PAUSED = false`).

> v1.252: the Instagram follow popup is off while the page is suspended (`INSTAGRAM_POPUP_PAUSED` in `src/utils/instagram.ts`; to switch back, set it false and update the pause test). While paused, `?popup=instagram` shows nothing. The footer link stays.

> این فایل **تنها منبع حقیقت** درباره‌ی معماری، قوانین و وضعیت پروژه است.
> `HANDOUT.md` و `PROMPT_FOR_NEW_CHAT.md` فقط به این فایل ارجاع می‌دهند. اگر چیزی در کد تغییر کرد، همین‌جا به‌روز شود.
>
> **آخرین بازبینی:** ۱۹ آذر ۱۴۰۵ (۱۰ دسامبر ۲۰۲۶) — نسخه‌ی کد: `بتا V 1.215`

---

## ۱. محصول در یک نگاه

وب‌اپ PWA فارسی (RTL) برای گالری‌گردی تهران. کاربر نمایشگاه‌های جاری را مرور و انتخاب می‌کند، اپ ترتیب بهینه‌ی بازدید را با توجه به ساعات کاری گالری‌ها و ترافیک تهران می‌سازد و مسیر را به اپ‌های ناوبری می‌فرستد.

| | |
|---|---|
| سرور اصلی (PRIMARY) | `https://artgasht.com` — فرانکفورت، پنل ادمین و اسکرپر فعال |
| سرور آینه (MIRROR) | `https://artgasht.ir` — (ساخته شده و فعال است؛ ۳ دی ۱۴۰۵ از بیرون بررسی شد) ایران، فقط‌خواندنی، هر ۵ دقیقه داده و رلیز را از PRIMARY سینک می‌کند؛ در قطعی اینترنت بین‌الملل قابل سوئیچ به حالت STANDALONE |
| مخزن | `github.com/ped-84/anti-gallery` (عمومی، عمداً: دقیقه‌ها و فضای Actions مخزن عمومی رایگان و نامحدود است و سهمیهٔ حساب خصوصی برای آرت‌گشت کافی نیست؛ تصمیم ۲۱ آذر ۱۴۰۵. هیچ رمز یا دادهٔ شخصی در مخزن نگذار. GitHub Pages خاموش است.) — شاخه‌ی `main` = سورس |

**قابلیت‌های اصلی**
- کاتالوگ نمایشگاه‌ها با فیلتر ۷ محدوده‌ی تهران (بخش ۶) و مدیوم؛ وضعیت تاریخ (افتتاحیه، در حال برگزاری، روزهای پایانی، منقضی) در `getExhibitionStatus()`.
- بهینه‌سازی مسیر (`src/utils/routeOptimizer.ts`): TSP با پنجره‌های زمانی؛ برای ≤۱۲ توقف Branch-and-Bound دقیق، بیشتر از آن Solomon I1 + Or-Opt. ضریب ترافیک عصر و جمعه‌ی تهران. فاصله‌ها از OSRM (تایم‌اوت ۱.۵ ثانیه) و در صورت خطا ماتریس آفلاین هاورسین.
- مبدأ پیش‌فرض: GPS زنده‌ی کاربر. خروجی به Google Maps، نشان و Waze (بلد فعلاً مخفی است).
- نقشه‌ی وکتور نشان (Mapbox GL) با لایه‌ی محدوده‌ی طرح ترافیک؛ SDK نقشه تا اولین تعامل کاربر لود نمی‌شود. فقط در `/en` نقشه‌ی پایه OpenFreeMap + MapLibre است (برچسب انگلیسی)؛ جزئیات در بخش «نقشه‌ی نسخه‌ی انگلیسی» پایین همین فایل.
- گشت‌های پیشنهادی (`src/data/curatedTours.ts` + `CuratedRouteRoadModal.tsx` + `src/utils/roadLayout.ts`): نقشه‌ی جاده‌ای کلی‌مورفیک با تب سواره/پیاده، درخت‌های کنار جاده و کاراکتر پیاده‌رو (`walkerRig.ts` + `RoadWalker.tsx`، نمای از بالا، فقط transform در هر فریم).
- **لینک مستقیم گشت (از v1.198):** `?tour=<route>&mode=walk|drive` نقشه‌ی جاده‌ای گشت‌های پیشنهادی را روی همان مسیر باز می‌کند (کلیدها: `karimkhan`، `beheshti-motahari`، `center-lolagar`، `elahiyeh-fereshteh`، `vanak-zafar`، `museum-laleh`، `niavaran-north`؛ اگر آن مسیر این هفته نبود، اولین مسیر موجود). پارامترهای `utm_*` در آدرس می‌مانند و GA آن‌ها را می‌خواند.
- **لینک مستقیم گالری (از v1.233):** `?gallery=<id>` پنجرهٔ همان گالری را باز می‌کند (پوستر، ساعت، آدرس، مسیریابی) و گشت بازدیدکننده را تغییر نمی‌دهد (رویداد `gallery_link_opened`). تا پنجره باز است پارامتر در آدرس می‌ماند؛ تا رسیدن فهرست سرور (حداکثر ۵ ثانیه) صبر می‌کند و گالریِ حذف‌شده باز نمی‌شود. پیام‌های دعوت گالری‌ها و هنرمندها از این لینک استفاده می‌کنند، نه لینک مسیر. منطق در `src/utils/sharedLinks.ts`؛ تست‌ها `scripts/test-shared-link.ts` و `scripts/e2e-links.py` (دستی).
- **سفیران (از v1.202):** لینک `?ref=<کد>` در مرورگر (localStorage: `ag_amb_ref` به‌مدت ۷ روز، شناسهٔ تصادفی `ag_vid`) نگه داشته می‌شود؛ اولین بار که کاربر گشت آماده انتخاب کند یا مسیر بسازد، `POST /api/amb/convert` یک بار روی سرور خودمان شمرده می‌شود (`src/utils/ambassador.ts`، منطق سرور در `scripts/ambassadors.ts`، داده در `data/ambassadors.json`). قواعد: ۱۰ هزار تومان برای هر کاربر، سقف ۱۰۰ کاربر (۱ میلیون) برای هر سفیر، سقف کل ۴۸۰ کاربر تا با جایزهٔ ۲۰۰ هزار تومانی نفر اول از ۵ میلیون رد نشود؛ بعد از سقف کل، شمارش برای همه متوقف می‌شود. هر شناسه فقط یک بار؛ بیش از ۳ تبدیل از یک IP در یک ساعت برای یک کد `flagged` می‌شود (IP فقط به‌صورت هش نمک‌دار). ربات تلگرام `@artgasht_ambassador_bot` با long polling (بدون webhook) و فقط روی PRIMARY، با `AMBASSADOR_BOT_TOKEN` در `/opt/artgasht/.env`. ثبت‌نام فقط با لینک دعوت `t.me/<bot>?start=<inviteCode>`، حداکثر ۱۲ سفیر. مدیر: کد یک‌بارمصرف در لاگ (`docker logs artgasht-app 2>&1 | grep "ambassador admin claim"`) و ارسال `/admin <کد>` به ربات؛ بعد `/report`، `/invite`، `/off <کد>`، `/on <کد>` و گزارش خودکار ساعت ۲۲ تهران. وضعیت در `/health` → `ambassadors`.
- **همراه و گزارش مشکل (از v1.203):** دکمهٔ «ارسال مسیر برای همراه» در پنل مسیر لینکی با `?g=<id>,<id>&mode=walk|drive&utm_source=invite&utm_medium=share` می‌سازد (Web Share یا کپی؛ رویداد `route_shared`). باز شدن این لینک همان گالری‌ها را در گشت می‌گذارد (رویداد `shared_route_opened`). عمداً `ref` ندارد چون `ref` فقط برای کد سفیر است. «گزارش مشکل» (پاورقی، پنل مسیر، یا لینک `?report=1` برای چالش باگ) با `POST /api/report` در `data/reports.jsonl` ذخیره و به مدیر ربات سفیران فرستاده می‌شود (`scripts/feedback.ts`، حداکثر ۸ گزارش در ساعت از یک IP؛ IP ذخیره نمی‌شود). در ربات: `/reports` ده گزارش آخر. دکمهٔ «شروع این گشت» در پنجرهٔ گشت‌های آماده حالا sticky است و روی دسکتاپ زیر صفحه نمی‌ماند.
- **گزارش‌های آناهیتا منصوری (v1.209):** مدیوم «نامشخص» در کارت و پنجرهٔ گالری نشان داده نمی‌شود؛ لینک ‎?report=1 دیگر پنجرهٔ گزارش را روی صفحه باز نمی‌کند و به‌جایش یک پیام ۱۵ ثانیه‌ای با دکمهٔ «گزارش مشکل» می‌آید (پارامتر از آدرس حذف می‌شود)؛ سقف متن گزارش ۱۵۰۰ نویسه (قبلاً ۵۰۰ و گزارش‌ها نصفه می‌رسید)؛ خطای WebGL نقشه پیام قابل فهم دارد.
- **پنل مدیریت پنهان با نام کاربری (v1.211):** `/admin`، `#/admin` و `?admin=1` دیگر کاری نمی‌کنند (۴۰۴). صفحهٔ ورود فقط در `/<ADMIN_PATH>` است و سرور آن صفحه را با `window.__AG_ADMIN__` علامت می‌زند؛ ورود نام کاربری و رمز می‌خواهد (`ADMIN_USERNAME`، `ADMIN_PASSWORD`، هر دو بدون زودبرگشت مقایسه می‌شوند). بدون `ADMIN_PATH` معتبر (۶ تا ۶۴ حرف و عدد و -، بدون کلمهٔ admin) پنل خاموش است. مقدارها از secrets مخزن (`ADMIN_PATH`، `ADMIN_USERNAME`، `ADMIN_PASSWORD`) در هر استقرار در `.env` سرور نوشته می‌شوند، فقط اگر هر سه تنظیم شده باشند. پل galleryinfo-import هم نام کاربری می‌خواهد.
- **اصلاح داده، جست‌وجو، سئو و امنیت (v1.210):** اصلاحات دستیِ بررسی‌شده در `src/data/corrections.ts` (نام ۰۰۹۸۲۱، آدرس و مختصات گالری وست/Vast طبق galleryinfo، هنرمند «در غیاب خدایان» و «صندلی بازی» از روی پوستر، ترجمه‌های انگلیسی) با `src/utils/dataCorrections.ts` روی دادهٔ نمایشی اعمال می‌شود، پس اسکرپر بعدی آن‌ها را برنمی‌گرداند؛ «هنرمندی» که در واقع نوع نمایشگاه است پاک می‌شود و برچسب محله همیشه یکی از ۷ محدوده است. `dedupeGalleries` حالا دو رکورد با نام متفاوت را هم ادغام می‌کند اگر ≤۲۵۰ متر فاصله و نمایشگاه جاری مشترک داشته باشند (اِن گالری، پلتفرم وَست) و نتیجه به ترتیب ورودی بستگی ندارد. جست‌وجو ي/ك عربی و نیم‌فاصله را یکی می‌کند و آدرس/محله/نوع را فقط از ابتدای کلمه می‌گیرد. تلفن‌های فاصله‌دار و پیشوند «آدرس:» از آدرس حذف می‌شوند (فارسی و انگلیسی). سرور: `X-Powered-By` حذف، ریدایرکت 301 از www، `/sitemap.xml` و خط Sitemap در robots، `/.well-known/security.txt`، صفحهٔ ناموجود ۴۰۴ با noindex، JSON-LD (WebSite + ItemList از ExhibitionEvent) و og:image (`public/og-image.png`) در صفحهٔ اصلی (`scripts/seo.ts`)، CSP فعلاً به‌صورت `Content-Security-Policy-Report-Only`. `/api/sync-now` فقط با توکن مدیر، `/api/sync-status` عمومی فقط زمان آخرین همگام‌سازی (جزئیات در `/api/admin/sync-status`)، `/api/config` دیگر `adminEnabled` نمی‌دهد و صفحهٔ ورود نام متغیر رمز را نمی‌نویسد. نشان ساعت در پنجرهٔ گالری دیگر ثابت «۱۶ تا ۲۰» نیست. smoke test این‌ها را چک می‌کند.
- **آیدی تلگرام در «گزارش مشکل» (v1.208):** خانهٔ اختیاری برای جایزهٔ چالش باگ؛ سرور فقط یک @username معتبر نگه می‌دارد (`contact` در reports.jsonl) و در پیام ربات می‌آورد. متن حریم خصوصی هم به‌روز شد.
- **آدرس و ساعت (v1.207):** `stripAddressExtras` در `persianUtils.ts` تلفن، روز تعطیل، ساعت کار، سایت و ایمیلی را که گالری‌اینفو به آدرس می‌چسباند از آدرس فارسی حذف می‌کند (۳۳ گالری تهران). ساعت با ثانیه (`15:30:00`) قبل از خواندن به `15:30` تبدیل می‌شود؛ قبلاً «۳۰ تا ۱۸» نشان داده می‌شد و مسیریاب هم ساعت باز شدن را ۳۰:۰۰ می‌خواند (گزارش کاربر، ۱۷ آذر).
- **فیلترها جدا از گشت‌های آماده (v1.206):** در کارت «بهترین مسیر آرت‌گشت» ردیف «نمایش:» فقط فیلترهاست و ردیف «گشت‌های آماده (یکی را بزن):» فقط گشت‌ها (پیشنهاد یک گزارش‌دهنده، تأیید پدرام ۱۷ آذر).
- **رفع گزارش‌های کاربران (v1.205):** لینک ?g= و ?tour= بعد از اعمال از آدرس حذف می‌شود (utm می‌ماند) تا رفرش انتخاب کاربر را برنگرداند؛ لینک مسیر اشتراکی روی موبایل مستقیم خلاصهٔ مسیر را نشان می‌دهد؛ مودال‌ها اسکرول صفحهٔ پشت را قفل می‌کنند (`src/hooks/useBodyScrollLock.ts`)؛ فوتر جای نوار شناور مسیریابی را دارد؛ متن‌های «گشت آماده جایگزین شد»، «همهٔ مسیر در Google Maps» و راهنمای نصب اندروید اصلاح شد.
- **مهلت پرداخت سفیران (v1.204):** در «قوانین» ربات آمده که پرداخت حداکثر تا پایان ۲۵ آذر ۱۴۰۵ انجام می‌شود (تصمیم پدرام، ۱۶ آذر).
- **استایل گاید (از v1.200):** `/styleguide` یک صفحه‌ی مستقل در `public/styleguide/index.html` (بیرون از SPA، noindex، فونت‌ها از `/fonts`): لوگو، اصول، رنگ، تایپوگرافی، شکل و سایه، اجزا و نگارش. منبعش `src/index.css` و `route-map.css` است؛ اگر آن‌ها عوض شد، این صفحه هم در همان PR به‌روز شود.
- پنل ادمین (`/#admin` یا `/admin`) روی PRIMARY: افزودن/ویرایش/حذف گالری و نمایشگاه، آپلود پوستر.
- PWA کامل (نصب، اسپلش، آیکون‌ها، shortcutها، Digital Asset Links برای گوگل‌پلی، AASA برای iOS)، صفحه‌ی حریم خصوصی `/privacy`.

**داده (در لحظه‌ی بازبینی)**: ۱۴۵ گالری در `src/data/galleries.json` (۱۰۳ تهران؛ اصفهان، شیراز و… در دیتابیس محفوظ‌اند ولی نمایش داده نمی‌شوند) و ۵۲ نمایشگاه در `src/data/exhibitions_fa.json`.

---

## ۲. پشته‌ی فنی

| لایه | ابزار |
|---|---|
| فرانت‌اند | React 19 + TypeScript + Vite 8، `base: './'` |
| استایل | Tailwind CSS v4 + کلاس‌های کلی‌مورفیک (`clay-card`, `clay-button`, `clay-input`)؛ مقیاس تایپ در `@theme` فایل `src/index.css` (بخش ۴، قانون ۱۱) |
| فونت | فارسی: Shabnam FD، لاتین: Ubuntu (`unicode-range`) — هر دو محلی در `public/fonts/` |
| نقشه | `@neshan-maps-platform/mapbox-gl` (فارسی)، `maplibre-gl` (فقط `/en`، devDependency) |
| بک‌اند | Express 4 در `server.ts`، اجرا با `tsx` محلی (`node_modules/.bin/tsx`) روی Node 20 Alpine |
| دیتابیس | فایل‌های JSON در پوشه‌ی `data/` (ولوم داکر) |
| زیرساخت | Docker Compose + Caddy v2 (TLS خودکار، هدرهای امنیتی، کش) |
| CI/CD | GitHub Actions (بخش ۵) |

---

## ۳. نقشه‌ی فایل‌ها

```text
server.ts                  بک‌اند: API، ادمین، آپلود، اسکرپر داخلی، image proxy، سرو بیلد
index.html                 پوسته‌ی پیش‌رندرشده (LCP)، لینک فونت‌ها و آیکون‌ها با ?v=نسخه
src/App.tsx                کامپوننت اصلی (~۱۹۰۰ خط): داده، فیلترها، تب‌ها، انتخاب، مسیر
src/components/
  Header.tsx               APP_VERSION، وردمارک، تغییر تم
  GalleryCard.tsx          کارت نمایشگاه
  GalleryDetailModal.tsx   جزئیات گالری، ساعات، ناوبری
  RouteSummaryPanel.tsx    پنل مسیر بهینه و تایم‌لاین توقف‌ها (~۱۰۰۰ خط)
  InteractiveMap.tsx       نقشه‌ی نشان (~۱۰۰۰ خط)
  CuratedToursModal.tsx    فهرست گشت‌های پیشنهادی
  CuratedRouteRoadModal.tsx + route-map.css   نقشه‌ی جاده‌ای گشت‌ها (بوم ۴۸۰ واحدی)
  RoadWalker.tsx           لایه‌ی کاراکتر پیاده‌رو روی جاده (موتورش src/utils/walkerRig.ts)
  AdminModal.tsx           پنل مدیریت
  ClayDropdown.tsx         دراپ‌داون اختصاصی (جایگزین select)
  ClayThemeToggle, ToastNotification, PwaInstallPrompt, PrivacyPolicyModal, ErrorBoundary, NavIcons
src/utils/                 persianUtils (ارقام، تاریخ جلالی، وضعیت نمایشگاه، formatDistanceFa/formatDurationFa/formatHoursFa)، routeOptimizer، roadLayout، walkerRig، imageUrl، topicFilter (فیلتر موضوع فهرست)
src/data/                  داده‌ی پایه (seed) که داخل ایمیج داکر کپی می‌شود
public/                    sw.js، manifest.json، آیکون‌ها، فونت‌ها، .well-known
scripts/                   اسکرپر (sync-galleryinfo.cjs)، استقرار، سینک آینه، بکاپ، تایمرهای systemd
.github/workflows/         deploy.yml (استقرار)، scheduled-scraper.yml (اسکرپ)، ci.yml (چک PR)، preview-build.yml (بیلد پیش‌نمایش شاخه‌های claude/**)
```

---

## ۴. قوانین الزامی

1. **نسخه:** هر تغییری که کد اپ را عوض می‌کند، نسخه را دقیقاً `0.001` بالا می‌برد، در همه‌ی این جاها با هم:
   - `src/components/Header.tsx` → `APP_VERSION`
   - `public/sw.js` → `CACHE_NAME`
   - `server.ts` → `version` در `/health` و `/api/config`
   - `public/manifest.json` → `id`
   - `index.html` → کوئری `?v=` آیکون‌ها و فاوآیکون‌ها

   تغییرهای فقط-مستند یا فقط-CI نسخه را بالا نمی‌برند (چون بالا رفتن نسخه کش همه‌ی کاربران را خالی می‌کند).
2. **فقط تهران در UI.** گالری‌های شهرهای دیگر در داده حذف نشوند؛ فیلتر فقط در `App.tsx`.
3. **ارقام فارسی** همیشه با `toPersianDigits()`. فونت فارسی شبنم، لاتین اوبونتو.
4. **صفر وابستگی خارجی در ران‌تایم** (فونت، CDN، اسکریپت). اپ باید روی اینترنت ملی کامل کار کند. سرویس‌های مجاز: نشان (داخلی)، OSRM فقط با فال‌بک آفلاین. تنها استثنا: کاشی‌های نقشه‌ی `/en` از `tiles.openfreemap.org` (بدون کلید)؛ اگر ظرف ۶ ثانیه کاشی نیامد، خودکار به نشان برمی‌گردد. استثنای دوم (از v1.198، به تصمیم پدرام): Google Analytics 4 (`G-14GTQH54JM`، property «Art Gasht» در حساب hosseini.amazon) در `src/utils/analytics.ts`؛ بعد از idle و async لود می‌شود، اگر googletagmanager در دسترس نباشد هیچ اثری روی اپ ندارد، روی localhost و مسیر ادمین خاموش است، Google signals و شخصی‌سازی تبلیغات خاموش. رویدادها: `deep_link_opened`، `curated_tour_clicked`، `route_optimized` (فقط بعد از اولین تعامل کاربر با صفحه، تا بازسازی خودکار مسیر ذخیره‌شده هنگام باز شدن صفحه شمرده نشود). منطقه‌ی زمانی property ترکیه است چون GA ایران را نمی‌پذیرد.
5. **هرگز `<select>` بومی؛** همیشه `ClayDropdown`.
6. **Rules of Hooks:** هیچ هوکی بعد از `return` شرطی یا داخل شرط (خطای React #310 قبلاً از همین آمد).
7. **برند تک‌رنگ:** لوگو و وردمارک در تم روشن سرمه‌ای `#10335e` و در تم تاریک سفید. آیکون لانچر نارنجی با نماد سرمه‌ای است (عمداً).
8. **انیمیشن‌های سنگین:** روی عنصری که با `offset-path` یا keyframe حرکت می‌کند `filter: drop-shadow` نگذارید؛ سایه را داخل SVG بکشید. (علت صفحه‌ی سفید v1.163: از دست رفتن context کارت گرافیک هم‌زمان با راه‌اندازی WebGL نقشه.) برای انیمیشن‌های اندام SVG از `transform-box: fill-box` استفاده کنید.
9. **سرویس‌ورکر** نباید با `controllerchange` اپ موبایل را ناخواسته رفرش کند. وضعیت در `sessionStorage` نگه داشته می‌شود.
10. پاسخ‌های چت به فارسی. (در Antigravity پاسخ داخل `<div dir="rtl">` قرار می‌گرفت؛ در محیط‌هایی که HTML رندر نمی‌کنند لازم نیست.)
11. **مقیاس تایپ:** فقط پله‌های `text-2xs` (۱۲) · `xs` (۱۳) · `sm` (۱۴) · `md` (۱۵) · `base` (۱۶) · `lg` (۱۸) · `xl` (۲۰) · `2xl` (۲۴) · `3xl` (۲۸). اندازه‌ی دلخواه `text-[Npx]` و متن زیر ۱۲ پیکسل ممنوع. ورودی‌های متنی روی موبایل ≥۱۶ پیکسل (iOS زوم نکند). روی متن فارسی `tracking-*` و `font-mono` نگذارید (حروف چسبیده‌اند؛ ارقام فارسی در فونت مونو نیستند) — برای ارقام هم‌عرض `tabular-nums`.
12. **نارنجی برند روی زمینه‌ی روشن فقط برای آیکون:** کنتراستش ۳:۱ است. متنِ `text-[#F76B1C]` در تم روشن خودکار `#C2410C` می‌شود (قانون CSS در `index.css`).
13. **داده‌ی ساختگی نشان ندهید:** مثلاً روزهای کاری در داده نیست، پس فقط ساعت واقعی (`formatHoursFa`) نمایش داده می‌شود.
14. **نقشه‌ی جاده‌ای روی گوشی کوچک‌شده نمایش داده می‌شود** (عرض بوم ۴۸۰ ← حدود ۰٫۷۷ روی ۳۹۰ پیکسل). اندازه‌ی متن داخل نقشه را با این ضریب حساب کنید.

---

## ۵. گردش کار و استقرار

**مسیر عادی (از ۱ آذر ۱۴۰۵):**
1. هر تغییر روی یک شاخه‌ی جدا انجام می‌شود (نه مستقیم روی `main`).
2. Pull Request باز می‌شود؛ `ci.yml` خودکار `tsc --noEmit`، `vite build`، تست smoke بک‌اند (`node scripts/smoke-test.mjs`) و بالا آوردن ایمیج داکر پروداکشن را اجرا می‌کند.
3. Claude بعد از سبز شدن CI خودش PR را **Merge** می‌کند (تصمیم پدرام، ۱۶ آذر ۱۴۰۵)؛ فقط برای کاری که آزمایش شده و پدرام خواسته یا پذیرفته. بعد `/health` را چک می‌کند.
4. Merge به `main` خودکار `deploy.yml` را اجرا می‌کند: تایپ‌چک ← بیلد ایمیج داکر ← انتقال با SSH به فرانکفورت ← `docker compose up` ← چک `/health` تا ۲ دقیقه ← در صورت شکست، **رول‌بک خودکار** به ایمیج قبلی ← ذخیره‌ی آخرین رلیز در `/opt/artgasht/release/{artgasht.tar.gz,VERSION}`.
5. آینه‌ی ایران هر ۵ دقیقه با `scripts/sync-pull.sh` (روی SSH فقط‌خواندنی `rrsync -ro` و پین‌شده در `known_hosts`) داده و رلیز جدید را از PRIMARY می‌گیرد. استقرار دستی با `scripts/deploy.ps1` (Fallback در قطعی GitHub یا اینترنت بین‌الملل، جزئیات در `DEPLOY.md`).
6. **ادغام خودکار:** برچسب `ship` روی PR بگذار؛ `auto-ship.yml` بعد از سبز شدن «PR check» (job «Typecheck and build») PR را merge می‌کند و `deploy.yml` را اجرا می‌کند (merge با توکن Actions رویداد push نمی‌سازد، پس dispatch صریح است). بدون برچسب هیچ اتفاقی نمی‌افتد. اگر merge نشد (conflict)، PR کامنت می‌گیرد.

**بیلد پیش‌نمایش (برای Claude که به npm دسترسی ندارد):** هر push به شاخه‌ی `claude/**`، `preview-build.yml` را اجرا می‌کند: تایپ‌چک + بیلد، و فایل‌های تولیدشده (بدون `public/`) به‌صورت base64 در لاگ همان job چاپ می‌شوند. با `gh run view <id> --log` لاگ گرفته، فایل‌ها بازسازی و کنار `public/` سرو می‌شوند و با Playwright اسکرین‌شات گرفته می‌شود. این workflow فقط‌خواندنی است و چیزی منتشر نمی‌کند.

**دستورات چک محلی:**
```bash
npx tsc --noEmit      # ویندوز: npm.cmd exec tsc -- --noEmit
npm run build         # ویندوز: npm.cmd run build
npm run dev           # سرور توسعه روی پورت 3000
```
بعد از استقرار: `https://artgasht.com/health` باید نسخه‌ی جدید را نشان دهد.

`deploy.yml` شناسهٔ commit را در `public/version.json` می‌نویسد (فقط در بیلد استقرار، داخل مخزن ذخیره نمی‌شود). `https://artgasht.com/version.json` همیشه می‌گوید کدام commit روی سرور است؛ داشبورد پروژه‌ها (`project-hub`) از همین می‌خواند.

**سکرت‌های GitHub Actions:** `DEPLOY_SSH_KEY`، `DEPLOY_KNOWN_HOSTS`.
**متغیرهای سرور (`/opt/artgasht/.env`):** نمونه در `.env.example` — `ADMIN_PASSWORD`، `ADMIN_SECRET`، `NESHAN_KEY_IR`، `NESHAN_KEY_COM`، `SERVER_ROLE`، `SCRAPER_ENABLED`.

---

## ۶. جریان داده

دو اسکرپر جدا داده‌ی galleryinfo.ir را می‌گیرند:

| اسکرپر | کجا می‌نویسد | زمان‌بندی |
|---|---|---|
| اسکرپر داخلی `server.ts` (فقط PRIMARY) | `data/galleries.json` روی سرور (همان چیزی که کاربر می‌بیند) | `isSyncDue`: شنبه تا چهارشنبه روزی یک بار ساعت ۱ بامداد، پنجشنبه هر ۳ ساعت، از ۲۲ پنجشنبه تا پایان جمعه هر ۳۰ دقیقه (به وقت تهران) |
| `scheduled-scraper.yml` | `src/data/*.json` در گیت (کامیت با `[skip ci]`، پس استقرار نمی‌کند) | همان برنامه (cron به UTC) |

**منبع‌ها (از v1.182)** — هر دو اسکرپر همان `scripts/sync-galleryinfo.cjs` را اجرا می‌کنند، به این ترتیب:
1. **API گالری‌اینفو (`AjaxCalls.asmx/GetMoreEvents`):** مستقیم یا از طریق رله‌ی PHP روی هاست ایران (`GALLERYINFO_RELAY_URL` + `GALLERYINFO_RELAY_TOKEN` با فایل `scripts/iran-relay/index.php`). وقتی رله تنظیم باشد، منبع `galleryinfo-relay` ثبت می‌شود، صفحات گالری‌های جدید (`/Gallery/fa/<id>`) و پوسترهای `galleryinfo.ir` هم مستقیم از طریق رله خوانده و روی دیسک فرانکفورت کش می‌شوند (`/api/image-proxy` و `prewarmTopImages` هم از همین رله پشتیبانی می‌کنند).
2. اگر `galleryinfo.ir` در دسترس نبود (از ۲۰۲۶-۱۱-۲۴ بدون رله از سرورهای خارج ایران باز نمی‌شود؛ DNS و وب‌سرورش یک IP ایرانی‌اند): **ترکیب خودکار کانال تلگرام `@galleryinfo_ir` (`scripts/telegram-source.cjs`) و وب‌سایت درز (`scripts/darz-source.cjs`)**.
   - تلگرام لینک `Event/fa/<id>` و `Gallery/fa/<id>` با شناسه‌ی واقعی گالری‌اینفو دارد، اما گاهی چند روز دیرتر آپدیت می‌شود.
   - `darz.art/fa/shows?group=tehran` و `shows-upcoming` افتتاحیه‌های همان پنج‌شنبه‌شب و جمعه را به‌موقع دارند؛ شناسه‌های رویداد منفیِ یکتا (`-899999..-100000`) می‌گیرند تا شناسه‌ی واقعی گالری‌اینفو (مثبت) هنگام وجود جایگزین شود، پوسترهای `arvanstorage.ir` را محلی کش می‌کنند (و `/api/image-proxy` هم با تایم‌اوت ۶ ثانیه از آن‌ها پشتیبانی می‌کند) و تا ۴ گالری جدید تهران مثل `امکان`، `نقطه هنری`، `آرت‌کایو` و `آیریس` هم از روی مختصات صفحه نمایشگاه افزوده می‌شوند.
   - نمایشگاه‌های منقضی (`closingDate < today`) هنگام همگام‌سازی پاک‌سازی و قدیمی‌ها با مقایسه تاریخ افتتاح (نه صرفاً بزرگی عددی `eventId`) مرتب می‌شوند؛ تورهای «فقط افتتاحیه» در `curatedTours.ts` هم به‌صورت پویا از محله‌های این هفته ساخته می‌شوند تا با تغییر گالری‌های هفته خالی نشوند.
3. **پل گوشی** (فوری، دستی): بوک‌مارکلت زیر روی galleryinfo.ir در مرورگر گوشیِ داخل ایران، فهرست کامل را می‌خواند و با رمز ادمین به `POST /api/admin/galleryinfo-import` می‌فرستد (فرم معمولی، بدون CORS؛ همان قفل ۵ تلاش ناموفق ورود ادمین). پوسترها از تلگرام کش می‌شوند.
**ورود دستی موقت (۶ آذر ۱۴۰۵):** موارد غیرموجود در درز مثل «میراث مستظرفه» گالری کاما (`-900006` از همشهری آنلاین) همچنان حفظ می‌شوند و پوسترهای دستی محلی در `public/assets/events/manual/` برای رویدادهای هم‌نام نگه داشته می‌شوند.

4. اگر هیچ منبعی کار نکرد، اسکریپت با کد ۱ تمام می‌شود (job گیت‌هاب قرمز، وضعیت خطا در `/api/sync-status`) و داده دست نمی‌خورد. منبع آخرین اجرا در `data/sync-report.json` (مثل `telegram+darz`) و فیلد `lastSource` در `/api/sync-status` است.

**پل بدون رمز ادمین (۶ آذر ۱۴۰۵، دستی):** اگر رمز ادمین در دسترس نیست، در مرورگرِ داخل ایران روی تب `galleryinfo.ir` (نه artgasht.com؛ آدرس نسبی `/AjaxCalls.asmx` به سایت ما می‌رود و CSP جلویش را می‌گیرد) سه کد را در Console اجرا کن و سه فایل دانلودشده را به Claude بده: (۱) `galleryinfo-events.json`: همان حلقه‌ی `GetMoreEvents` با `Blob`؛ (۲) `galleryinfo-posters.json`: `fetch(Poster1)` هر رویداد و ذخیره با `FileReader.readAsDataURL`، چون سرور ما به تصویرهای galleryinfo.ir دسترسی ندارد؛ (۳) `galleryinfo-galleries.json`: HTML صفحه‌ی `/Gallery/fa/<id>` گالری‌های جدید. بعد: `node scripts/sync-galleryinfo.cjs --events-file events.json` با `DATA_DIR` موقت، پوسترها در `public/assets/events/g/Event_<id>.jpg`، و PR فقط‌داده (بدون بامپ نسخه). نکته: حالت bridge گالری جدید را فقط با پست تلگرام می‌سازد و بدون آن رد می‌کند (`no location available`)؛ گالری‌های جدید را از صفحه‌ی خودشان (آدرس، تلفن، ساعت، `markers = [{... "lat", "lng"}]`) دستی یا با نسخه‌ی موقتی اسکریپت اضافه کن و آدرس را از تلفن/ساعت/وب‌سایت جدا کن. آدرس‌ها و مختصات بررسی شود: regex قدیمی طول جغرافیایی غیر تهران (مثلاً مشهد ۵۹.۴۸) را نمی‌گیرد و ۵۱.۴۱۵ می‌گذارد.

**نمایشگاه‌های تمام‌شده:** galleryinfo نمایشگاه تمام‌شده را از فهرست «فعلی» برمی‌دارد؛ از v1.182 اسکرپر `sync-galleryinfo.cjs` به‌صورت خودکار پس از هر همگام‌سازی نمایشگاه‌های منقضی (`closingDate < today`) را پاک‌سازی و مختصات سراسری ایران (از جمله مشهد و شیراز) را پارس می‌کند.

**طرح خودکار (پیشنهاد، ساخته نشده):** آینه‌ی ایران (`artgasht.ir`) به galleryinfo می‌رسد و با SSH به PRIMARY دسترسی دارد؛ می‌تواند رویدادها، صفحه‌ی گالری‌های جدید و پوسترها را بگیرد و به PRIMARY بفرستد تا `--events-file` اجرا شود، بدون رمز ادمین. از v1.239 به‌جای این طرح، PRIMARY از راه `/api/gi-relay` آینه می‌خواند.

**پوستر خودکار (v1.223):** `scripts/fill-posters-darz.cjs` پوسترهای galleryinfo که در کش نیستند را از همان نمایشگاه در darz.art (همان گالری و عنوان، یا تنها نمایشگاه آن گالری با همان روز افتتاح) یا پست تلگرام @galleryinfo_ir (با شناسه‌ی رویداد) می‌گیرد و زیر کلید همان آدرس galleryinfo در کش می‌نویسد. سرور آن را هنگام بالا آمدن، بعد از هر همگام‌سازی و هر ۶ ساعت اجرا می‌کند.

بوک‌مارکلت پل (به‌عنوان آدرس یک بوک‌مارک ذخیره شود، روی galleryinfo.ir زده شود). از v1.222 نام کاربری می‌خواهد و پوسترهایی را که سرور ندارد (`GET /api/missing-posters`، CORS فقط برای galleryinfo.ir) از همان مرورگر می‌گیرد و در فیلد `posters` می‌فرستد؛ سرور آن‌ها را در کش `/api/image-proxy` می‌نویسد. اگر فهرست گرفته نشد، پوستر ۳۰ رویداد اول را می‌فرستد:

```
javascript:(async()=>{try{if(!/galleryinfo\.ir$/.test(location.hostname)){alert('Open galleryinfo.ir first');return}var u=prompt('Artgasht admin username');if(!u)return;var p=prompt('Artgasht admin password');if(!p)return;var a=[],s=0;while(s<900){var r=await fetch('/AjaxCalls.asmx/GetMoreEvents',{method:'POST',headers:{'Content-Type':'application/json; charset=utf-8'},body:JSON.stringify({count:18,skip:s,city:0,media:0,year:0,stat:'current'})});var b=(await r.json()).d||[];a=a.concat(b);if(b.length<18)break;s+=18}if(!a.length){alert('No events found');return}var miss=[],ok=0;try{miss=(await (await fetch('https://artgasht.com/api/missing-posters')).json()).paths||[];ok=1}catch(e){}if(!ok)a.slice(0,30).forEach(function(e){[e.Poster1,e.PosterSmall].forEach(function(x){if(x){var q=x.replace(/^https?:\/\/galleryinfo\.ir/,'').split('#')[0].split('?')[0];if(miss.indexOf(q)<0)miss.push(q)}})});var po={};for(var i=0;i<miss.length&&i<80;i++){try{var bl=await (await fetch(miss[i])).blob();if(!/^image\//.test(bl.type))continue;po[miss[i]]=await new Promise(function(res){var fr=new FileReader();fr.onload=function(){res(fr.result)};fr.readAsDataURL(bl)})}catch(e){}}var f=document.createElement('form');f.method='POST';f.action='https://artgasht.com/api/admin/galleryinfo-import';f.acceptCharset='UTF-8';[['username',u],['password',p],['events',JSON.stringify(a)],['posters',JSON.stringify(po)]].forEach(function(x){var t=document.createElement('textarea');t.name=x[0];t.value=x[1];f.appendChild(t)});f.style.display='none';document.body.appendChild(f);f.submit()}catch(e){alert('Error: '+e.message)}})()
```

ویرایش‌های ادمین فقط در `data/galleries.json` سرور ذخیره می‌شوند. **داده‌ی سرور منبع حقیقت است.** هنگام بالا آمدن کانتینر، `syncGalleriesFromSeed()` داده‌ی پایه‌ی داخل ایمیج را با آن **ادغام** می‌کند (از v1.164):
- رکوردی که روی سرور نیست اضافه می‌شود.
- برای id مشترک، نسخه‌ی پایه فقط اگر `updatedAt` آن جدیدتر باشد جایگزین می‌شود؛ در غیر این صورت نسخه‌ی سرور می‌ماند.
- هیچ رکوردی از سرور حذف نمی‌شود. قبل از هر تغییر یک نسخه‌ی پشتیبان در `data/backups/startup/` ذخیره می‌شود (۱۰ تای آخر).

**حذف نرم:** حذف از پنل ادمین رکورد را با `deleted: true` علامت می‌زند و پاک نمی‌کند، تا حذف به آینه برسد و با استقرار بعدی برنگردد. `/api/galleries` و `/health` رکوردهای حذف‌شده را نمی‌فرستند.

**قفل هم‌زمانی:** وقتی اسکرپر داخلی در حال اجراست، ذخیره‌ی ادمین با پیام «یک دقیقه دیگر دوباره ذخیره کنید» (409) رد می‌شود تا اسکرپر ویرایش را رونویسی نکند.

همه‌ی نوشتن‌های JSON (سرور و اسکرپر) اتمیک‌اند: اول فایل موقت، بعد rename.

**دسته‌بندی ۷ محدوده‌ی تهران**
1. نیاوران و شمال تهران — نیاوران، فرمانیه، کامرانیه، اقدسیه، تجریش، قیطریه، دروس، پاسداران، تهرانپارس…
2. الهیه و فرشته — فرشته، الهیه، زعفرانیه، محمودیه، ولنجک، پارک‌وی…
3. ونک، میرداماد و ظفر — ونک، ملاصدرا، شیخ بهایی، میرداماد، ظفر، جردن، گاندی…
4. بهشتی و مطهری — مطهری، بهشتی، میرعماد، سهروردی، قائم‌مقام، وزرا، پاکستان…
5. کریم‌خان و مرکز — کریمخان، سنایی، خردمند، ویلا، سپند، آبان، حافظ، باغ هنر…
6. مرکز، انقلاب و امیرآباد — انقلاب، کارگر، امیرآباد، پارک لاله، کشاورز، فلسطین، فاطمی، موزه هنرهای معاصر…
7. غرب تهران — سعادت‌آباد، شهرک غرب، پونک، مرزداران، صادقیه، ستارخان، اکباتان.

---

## ۶٫۵. موتور مسیریابی (`src/utils/routeOptimizer.ts`)

مسئله TSP با پنجره‌ی زمانی (OPTW) است: هدف اول **بیشترین تعداد گالریِ قابل بازدید**، بعد کمترین هزینه.
- **هزینه‌ی هر گام:** زمان سفر + جریمه‌ی انتظار (تا ۴۵ دقیقه ۰٫۵۵ بر دقیقه، بعد ۱٫۸) + ۳× کمبود زمان بازدید − پاداش کوچک برای حاشیه تا بسته شدن گالری.
- **پنجره‌ها:** از `openingHours` نمایشگاه یا ساعت گالری؛ چندبازه‌ای پشتیبانی می‌شود. بازدید فشرده تا حداقل `max(15, dwell/2)` دقیقه مجاز است.
- **≤ ۱۲ گره:** Branch-and-Bound با ترتیب EDF و هرس تسلط (mask, lastNode) و سقف ۴۰ms. **بیشتر یا تایم‌اوت:** درج Solomon I1 + جابه‌جایی Or-Opt.
- **ماتریس زمان:** OSRM Table (۱٫۵ ثانیه) وگرنه هاورسین × ۱٫۳ (پیاده ۴٫۵، خودرو ۲۲ کیلومتر بر ساعت + ۴ دقیقه پارک). ضریب ترافیک ساعتی فقط برای خودرو.
- **ثابت‌ها:** موقعیت کاربر و گالری شروع انتخابی با `fixedPrefixLength` در ابتدا قفل می‌شوند (اگر گالری شروع همان لحظه بسته باشد، قفلش برداشته می‌شود)؛ گالری پایان یا آخرین است یا اصلاً در مسیر نیست.
- **مدت بازدید** پیش‌فرض ۱۵ دقیقه (کلید `gallery_visit_duration_min`)، یکی در پنل و موتور.

اصلاحات v1.166: (۱) سرور عمومی OSRM فقط پروفایل خودرو دارد و زمان پیاده‌روی تا ~۵ برابر کمتر حساب می‌شد؛ حالا زمان پیاده از مسافت خیابانی (سقف خط مستقیم × ۱٫۳۵) با ۴٫۵ کیلومتر بر ساعت ساخته می‌شود. (۲) جفت‌نقطه‌ی بدون مسیر در OSRM دیگر «۱ دقیقه» حساب نمی‌شود. (۳) با فعال بودن GPS، «شروع از این گالری» نادیده گرفته می‌شد. (۴) گالری پایان در مسیرهای ناقص وسط مسیر می‌آمد و در حالت هیوریستیک اصلاً رعایت نمی‌شد. (۵) پیش‌فرض مدت بازدید موتور (۳۵) با پنل (۱۵) نمی‌خواند. (۶) درخواست route با `steps=false` (پاسخ سبک‌تر).

---

## ۶٫۶. تشخیص مدیوم نمایشگاه (`scripts/medium-classifier.cjs`)

در پایان هر همگام‌سازی برای هر نمایشگاه `medium` و `mediumSource` نوشته می‌شود. ترتیب شواهد:
1. **admin:** انتخاب دستی در پنل ادمین؛ هیچ‌وقت بازنویسی نمی‌شود. پیش‌فرض فرم «تشخیص خودکار» است.
2. **text:** واژه‌های عنوان، خط نوع («نمایشگاه گروهی عکس» از پست تلگرام)، فیلدهای دسته‌ی منبع، و خط هنرمند فقط وقتی توصیفی است (نام آدم‌ها خوانده نمی‌شود: «فرشید» ← «فرش»).
3. **statement:** متن صفحه‌ی خود نمایشگاه (درز مستقیم، گالری‌اینفو از طریق رله) با دست‌کم دو سرنخ.
4. **vision:** پوستر با مدل بینایی؛ اول Gemini (`GEMINI_API_KEY`)، و Claude (`ANTHROPIC_API_KEY`) فقط وقتی Gemini خطا بدهد. هر پوستر یک بار، حداکثر ۴۰ در هر اجرا. مدل اجازه دارد «نامشخص» بگوید.
5. **unknown:** «نامشخص» / «Unspecified». هیچ پیش‌فرض ساختگی.

قواعد واژه‌ها در `src/data/mediumRules.json` مشترک بین سرور و کلاینت است؛ `scripts/test-medium.ts` در CI یکسان بودن و رفتار «نامشخص» را چک می‌کند. متن صفحه‌ها و جواب‌های بینایی در `data/medium-cache.json` نگه داشته می‌شوند (به کاربر ارسال نمی‌شوند). نتیجه‌ها با `eventId` (یا گالری + عنوان) بین اجراها منتقل می‌شوند؛ قبلاً هر همگام‌سازی شیء نمایشگاه را از نو می‌ساخت و مدیوم ثبت‌شده‌ی ادمین پاک می‌شد. `EVENT_MEDIUM_MAP` در `persianUtils.ts` (۶۹ نتیجه‌ی تحلیل دستی قدیمی پوسترها) هنوز در کلاینت قبل از واژه‌ها خوانده می‌شود. `scripts/analyze-posters.cjs` قدیمی هیچ‌جا صدا زده نمی‌شد و حذف شد.

---

## ۶٫۷. آدیت دوره‌ای (از v1.210)

ده بار «آدیت» قبلی فقط تایپ‌چک، بیلد، smoke test و چند اسکرین‌شات بود؛ داده، سئو و امنیت را نمی‌دید و بازبین همان سازنده بود. حالا سه لایه داریم:

1. **خودکار، هر روز ساعت ۷:۱۰ تهران و بعد از هر استقرار** (`.github/workflows/audit.yml`، دستی هم با Run workflow):
   - `scripts/audit-site.mjs`: صفحه‌ها و ۴۰۴ واقعی، هدرهای امنیتی (HSTS، nosniff، X-Frame-Options، CSP، نبود X-Powered-By)، ریدایرکت www و http، sitemap و robots، og:image و JSON-LD، نسخهٔ `/health` برابر مخزن، محافظت `/api/sync-now`، رد شدن آدرس‌های داخلی در `image-proxy` (SSRF)، نسخه‌های TLS (۱.۰ و ۱.۱ نباید پذیرفته شوند)، تعداد گالری و نمایشگاه جاری، سرعت.
   - `scripts/audit-data.ts` روی `/api/galleries` زنده: همان پاک‌سازی اپ (اصلاحات، ادغام تکراری‌ها، قالب آدرس، نام انگلیسی) را اجرا می‌کند و بعد چک می‌کند: نام شبیه کد، مختصات بیرون از تهران یا گردشده، متن اضافه در آدرس فارسی و انگلیسی، برچسب محلهٔ خارج از ۷ محدوده، نمایشگاه بدون هنرمند یا با «نوع» به‌جای هنرمند، ساعت ناخوانا یا غیرعادی، بازهٔ تاریخ، پوستر، عنوان/نام/آدرس انگلیسیِ حرف‌نویسی‌شده، یک نمایشگاه زیر دو گالری.
   - Lighthouse موبایل (کارایی، دسترس‌پذیری، بهترین روش‌ها، سئو).
   - گزارش در صفحهٔ Summary همان اجرا و artifact «audit-report». اجرای قرمز یعنی یافتهٔ سطح خطا. در PRها هم آدیت دادهٔ seed فقط گزارش می‌شود.
2. **اصلاح داده بدون جنگ با اسکرپر:** هر اصلاح دستیِ بررسی‌شده در `src/data/corrections.ts` با توضیح منبع (صفحهٔ galleryinfo یا پوستر)؛ نام انگلیسی گالری/هنرمند/آدرس در `src/data/translationsEn.ts`.
3. **بازبینی مستقل هفتگی:** کسی (یا عاملی) که کد را ننوشته، با چک‌لیست سند «روند آدیت دوره‌ای» در درایو، سایت را مثل کاربر می‌گردد (موبایل و دسکتاپ، فارسی و انگلیسی، روشن و تاریک، کیبورد عربی، جست‌وجو، گشت آماده، مسیر، اشتراک لینک، فرم گزارش) و گزارش خودکار هفته را مرور می‌کند.

اجرای محلی: `npm run audit:data` (روی seed) یا `npx tsx scripts/audit-data.ts --url https://artgasht.com/api/galleries`؛ `npm run audit:site -- --base https://artgasht.com`.

## ۷. تاریخچه‌ی کوتاه

- **۱۴–۱۵ آبان ۱۴۰۵ (تا v1.061):** شروع در Google Antigravity / AI Studio با یک implementation plan؛ هسته‌ی اپ، نقشه‌ی نشان، اسکرپر، فیلتر تهران، ClayDropdown، شروع مسیر از موقعیت کاربر.
- **۱۶–۱۸ آبان (v1.062–1.089):** گشت‌های پیشنهادی و نقشه‌ی جاده‌ای، PWA، نام «آرت‌گشت»، تحلیل پوستر با مدل بینایی.
- **۱۹–۲۱ آبان (v1.091–1.096):** معماری دو سروره و حالت STANDALONE، پنل ادمین، داکر و Caddy، استقرار خودکار با GitHub Actions.
- **۲۲–۲۴ آبان (تا v1.120):** ظرافت‌های نقشه‌ی جاده‌ای، برند تک‌رنگ، وضعیت تاریخ نمایشگاه‌ها، پایدارسازی اسکرپر.
- **۲۵–۲۷ آبان (v1.124–1.146):** سرعت (پیش‌رندر پوسته، LCP ~۱ ثانیه)، PWA کامل، آمادگی گوگل‌پلی و iOS، موتور TSP با پنجره‌ی زمانی (v1.136)، برندینگ.
- **۲۸ آبان – ۱ آذر (v1.147–1.163):** مسیریابی و ناوبری، فیلتر گشت‌ها، تب پیاده، کاراکتر پیاده‌رو، رفع کرش صفحه‌ی سفید (v1.159، v1.161)، race condition انتخاب گشت (v1.162) و کرش GPU انیمیشن کاراکتر پیاده‌رو (v1.163).
- **۱ آذر ۱۴۰۵:** ادامه‌ی توسعه با Claude؛ گردش کار PR-محور (بخش ۵).
- **۲ آذر ۱۴۰۵ (v1.166):** بازبینی کامل سایت: مقیاس تایپ یکدست، کاراکتر پیاده‌روی جدید، نقشه‌ی جاده‌ای خواناتر با درخت، اصلاح‌های موتور مسیریابی (بخش ۶٫۵)، حذف متن ساختگی روزهای کاری.
- **نسخه‌ی v1.183:** افزودن نسخه‌ی کامل انگلیسی و چپ‌به‌راست (`dir="ltr"`, `lang="en"`) در مسیر `/en` (و `/en/privacy`، `/en/admin`) با تغییر کامل ترازهای RTL به LTR، فونت Ubuntu در حالت انگلیسی، تاریخ میلادی و ساعت ۲۴ساعته، دیکشنری کامل نام گالری‌ها/آدرس‌ها/نمایشگاه‌ها/هنرمندان/تورهای آماده (`src/i18n/LocaleContext.tsx`، `src/data/translationsEn.ts`، `src/utils/englishUtils.ts`) و دکمه‌ی سوئیچ `FA / EN` در هدر کنار دکمه‌ی تم.

- **۱۱ آذر ۱۴۰۵ (v1.185):** اصلاح نسخه‌ی انگلیسی پس از بازبینی: حرف‌نویسی بهتر برای داده‌های بی‌ترجمه (فرهنگ واژه‌ها و نام‌های رایج + افزودن مصوت کوتاه؛ دیگر «Mntghh» و «Ftahi» نه)، ترجمه‌ی موارد درز این هفته و آدرس واقعی گالری‌های ۱۰۳۱–۱۰۳۴، حذف تکراری‌ها در نمای عمومی (`src/utils/dedupeGalleries.ts`: گالری هم‌نام در فاصله‌ی ≤۳۰۰ متر، نمایشگاه هم‌عنوان، کپی منفی‌شناسه‌ی نمایشگاهی که سالن هم‌ساختمان دارد؛ پنل ادمین داده‌ی خام را می‌بیند)، گالری‌های هم‌ساختمان (≤۴۰ متر) در مسیر همیشه پشت‌سرهم (`groupColocatedStops`)، گام‌های زیر ۳۰۰ متر در مسیر خودرو «پیاده» نمایش داده می‌شوند، مدیوم دیگر «نقاشی» حدس زده نمی‌شود (بخش ۶٫۶)، برچسب «این هفته» فقط وقتی آخرین افتتاحیه در هفته‌ی جاری (شنبه تا جمعه) است و در غیر این صورت «آخرین افتتاحیه‌ها/تازه»، شمارنده‌های نقشه هم‌عدد با فهرست (شمارش گالری، نه پین)، تلفن بین‌المللی ‎+98 در `/en`، برچسب‌های انگلیسی نقشه‌ی نشان در `/en` (اگر کاشی `name:en` داشته باشد)، `canonical` و `hreflang`، و طبقه‌بندی سعادت‌آباد در «غرب تهران».
- **۱۱ آذر ۱۴۰۵ (v1.192):** نقشه‌ی `/en` با OpenFreeMap + MapLibre (برچسب انگلیسی، فال‌بک خودکار به نشان)؛ فونت عنوان نمایشگاه در `/en`: Kalam (v1.190–1.191).
- **۱۱ آذر ۱۴۰۵ (v1.193):** حذف نوار کردیت نقشه‌ی `/en` به درخواست پدرام (ریسک لایسنس OSM/OpenFreeMap توضیح داده شد و پذیرفته شد).
- **۳ دی ۱۴۰۵ (v1.237):** فیلتر موضوع در فهرست (`src/utils/topicFilter.ts`، `src/components/TopicFilter.tsx`): نقاشی، طراحی، مجسمه و حجم، عکاسی، چاپ دستی، «سایر» (همهٔ بقیه، شامل «نامشخص» و نقاشی‌خط). فقط نمایشگاه در حال برگزاری جواب موضوع است؛ کارت و پنجرهٔ جزئیات همان نمایشگاه را نشان می‌دهند. موضوع خالی پنهان است و انتخاب ذخیره نمی‌شود. تست: `scripts/test-topic-filter.ts`.
- **۳ دی ۱۴۰۵ (v1.238):** گشت ذخیره‌شده ۶ روز بعد از آخرین تغییر خالی می‌شود (`src/utils/tourExpiry.ts`، تست `scripts/test-tour-expiry.ts`)؛ برچسب داخل ClayDropdown کپسولی شد.
- **۳ دی ۱۴۰۵ (v1.239):** رله‌ی galleryinfo روی خود آینه‌ی ایران (`scripts/gi-relay.ts`، مسیر `/api/gi-relay` فقط در نقش mirror و فقط برای IP سرور اصلی). PRIMARY در production خودش `GALLERYINFO_RELAY_URL` را روی آن می‌گذارد. آینه ساخته شده و رلیز را خودکار می‌گیرد.
- **۳ دی ۱۴۰۵ (v1.241):** galleryinfo فهرست نمایشگاه‌ها را از `/AjaxCalls.asmx/GetMoreEvents` به `/API/GetMoreEvents` برده است (`scripts/galleryinfo-api.cjs`). وقتی خواندن مستقیم خراب است، `upstreamError` در `/api/sync-status` علت را می‌گوید.
- **۳ دی ۱۴۰۵ (v1.242):** فهرست galleryinfo فقط با کوکی بازدیدکننده‌ی صفحه‌ی `/Events/fa` جواب می‌دهد (بدون آن: کلمه‌ی `user`)؛ رله خودش اول صفحه را باز می‌کند. ورود یا حساب لازم نیست.
- **۳ دی ۱۴۰۵ (v1.244):** علت واقعی `user`: درخواست فهرست بدون هدر `Origin` رد می‌شود (مرورگر خودش می‌فرستد). رله هم کوکی و هم `Origin` می‌فرستد.
- **۴ دی ۱۴۰۵ (v1.245):** نشان اینستاگرام در فوتر (سرمه‌ای، در تم تاریک سفید). آدرس فقط در `src/utils/instagram.ts`. شمار کلیک از رویداد `instagram_clicked` با `placement` در GA4 می‌آید؛ UTM را اینستاگرام به ما گزارش نمی‌دهد.
- **پاپ‌آپ اینستاگرام (v1.246):** کارت «ایستگاه آخر» (`InstagramFollowPopup.tsx`، قواعد نمایش در `utils/instagramPopup.ts`): به‌محض رد شدن از ۳۰٪ صفحه، بدون انتظار (از v1.248؛ پیش‌نمایش فوری: `?popup=instagram`)؛ بستن = ۳۰ روز، رفتن به اینستاگرام (پاپ‌آپ یا فوتر) = هرگز؛ با پنجرهٔ باز، پیام یا اعلان نصب نمی‌آید. رویدادها: `instagram_popup_shown`، `instagram_popup_closed`، `instagram_clicked`.

حدود ۱۴۶ کامیت دستی در ۱۸ روز؛ تقریباً هر درخواست = یک نسخه.

---

## ۸. مشکلات شناخته‌شده

**رفع‌شده در v1.164:** پاک شدن ویرایش‌های ادمین با استقرار، رمز پیش‌فرض در کد عمومی، توکن ادمین بدون انقضا، آپلود هر نوع فایل، نوشتن غیراتمیک JSON. تست smoke بک‌اند (`scripts/smoke-test.mjs`) روی هر PR همه‌ی این‌ها را دوباره چک می‌کند.

**امنیت ادمین (از v1.164):** بدون `ADMIN_PASSWORD` (حداقل ۱۲ کاراکتر) و `ADMIN_SECRET` (حداقل ۱۶ کاراکتر) با مقدار غیرنمونه در `.env`، پنل ادمین خاموش است؛ `/health` فیلد `adminConfigured` را نشان می‌دهد. توکن ورود ۱۲ ساعت اعتبار دارد و با عوض شدن رمز، همه‌ی نشست‌ها باطل می‌شوند. آپلود فقط JPG/PNG/WebP/GIF (تشخیص از بایت‌های خود فایل)، حداکثر ۱۰ مگابایت.

**رفع‌شده در v1.165:** ایمیج سبک. در `dependencies` فقط `express` و `tsx` مانده و بقیه (react، vite، نقشه‌ها…) `devDependencies` هستند که فقط در مرحله‌ی بیلد داکر نصب می‌شوند (۹۷ پکیج به‌جای ۲۶۵). `@google/genai`، `dotenv` و `bun.lock` استفاده‌نشده حذف شدند. باگ پنهان هم رفع شد: `tsx` قبلاً در ایمیج نصب نمی‌شد و `npx` هر بار موقع بالا آمدن کانتینر آن را از اینترنت دانلود می‌کرد؛ یعنی روی آینه‌ی ایران در قطعی اینترنت سرور بالا نمی‌آمد. CI حالا ایمیج پروداکشن واقعی را می‌سازد و بالا می‌آورد.

**رفع‌شده در v1.166:** بخش ۶٫۵ (مسیریابی)؛ `filter: drop-shadow` روی ماشینِ متحرک نقشه‌ی جاده‌ای (همان کلاس خطای v1.163) حذف و سایه داخل خود ماشین کشیده شد؛ کاراکتر پیاده‌روی CSS (۹ انیمیشن بی‌نهایت) با نسخه‌ی rAF جایگزین شد؛ برچسب فاصله‌ها در نقشه‌ی جاده‌ای با `direction: ltr` به‌هم‌ریخته بود.

**فونت عنوان نمایشگاه‌ها:** «فاطمه فرامرزیان»، رایگان (kafice.ir/product/font31). فقط حروف فارسی در `public/fonts/fateme/Fateme.woff` (حدود ۲۵KB) نگه داشته شده؛ کلاس `.font-exhibit` در `src/index.css`. چون قانون کلی فونت `!important` است، این کلاس هم باید `!important` بماند. تک‌وزن (۴۰۰) است؛ `font-bold` رویش نگذارید. در نسخه‌ی انگلیسی (`/en`، از v1.184) از فونت خودمیزبان **Philosopher** (`public/fonts/philosopher/`) با وزن Bold (۷۰۰) روی `html[dir="ltr"] .font-exhibit` و `.ag-overlay-root[dir="ltr"] .ag-card__show` استفاده می‌شود.

**نقشه‌ی نسخه‌ی انگلیسی (v1.192، کردیت حذف‌شده در v1.193):** نقشه‌ی نشان برچسب انگلیسی ندارد، پس در `/en` (و فقط آنجا) `InteractiveMap.tsx` به‌جای SDK نشان از MapLibre GL 6 با استایل‌های `https://tiles.openfreemap.org/styles/liberty` (روشن) و `/dark` (تاریک) استفاده می‌کند؛ برچسب‌ها با `coalesce(name:en, name_en, name:latin, name_int, name)` لاتین می‌شوند. مارکرها، لایه‌ی محدوده‌ی طرح ترافیک و مسیریابی (OSRM) بدون تغییر‌اند؛ دکمه‌ی «ترافیک زنده» فقط روی نشان (فارسی) هست. اگر OpenFreeMap تا ۶ ثانیه کاشی ندهد، ≥۴ خطا بخورد یا مقداردهی شکست بخورد، `enProviderFailed` روشن می‌شود و همان صفحه با نشان بالا می‌آید. کردیت: از v1.193 به تصمیم صریح پدرام کنترل attribution نقشه‌ی `/en` خاموش است (`attributionControl: false`). توجه: لایسنس OpenStreetMap/OpenMapTiles و شرایط OpenFreeMap نمایش کردیت را می‌خواهند؛ این ریسک لایسنسی را مالک پذیرفته. اگر بعداً اعتراضی آمد، ساده‌ترین راه برگرداندن کنترل (`attributionControl: { compact: true }`) یا یک خط کردیت در فوتر `/en` است. MapLibre 6 فایل worker را کنار خود می‌خواهد؛ با `import 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'` و `setWorkerUrl` به یک asset هم‌مبدأ وصل شده (بدون آن در build خطای «Worker failed to load» می‌دهد). تست‌شده در sandbox فقط با استایل ساختگی؛ نمایش واقعی کاشی‌ها و پوشش برچسب انگلیسی تهران باید روی دامنه دیده شود. نکته‌ی شبکه: داخل ایران ممکن است OpenFreeMap در دسترس نباشد (فال‌بک نشان این را پوشش می‌دهد).

**فونت عنوان نمایشگاه‌ها در نسخه‌ی انگلیسی (v1.190):** «Kalam Bold» با مجوز OFL (`public/fonts/kalam/`، زیرمجموعه‌ی Latin و Latin-Ext). جایگزین کنار گذاشته‌شده: «Baumans» (OFL) در `public/fonts/baumans/Baumans-Regular.woff2`؛ برای تعویض یک `@font-face` در `src/index.css` اضافه کن و `font-family` قانون `html[dir="ltr"] .font-exhibit` و `.ag-card__show` در `route-map.css` را عوض کن، وزن ۴۰۰. ابزار آزمایش فونت (`?fontlab`) در v1.190 برداشته شد و فونت‌های آزمایشی با مجوز شخصی (Rebelion، Pallistha، Beacon، Madeleina Sans، Gabriella، Barcelona، Devil Lairs، Rascall، Kulldesak، Bryshty، Jabawoky) از مخزن حذف شدند؛ در تاریخچه‌ی git (v1.187–v1.189) هنوز هستند.

**باقی‌مانده (به فاز دیزاین موکول شد):**
1. **فایل‌های خیلی بزرگ:** `App.tsx`، `RouteSummaryPanel.tsx`، `InteractiveMap.tsx` (تقسیم آن‌ها نیاز به اجرای اپ و اسکرین‌شات دارد).
2. **تست UI خودکار** (بالا آمدن صفحه بدون صفحه‌ی سفید) هنوز نیست؛ smoke فعلی فقط بک‌اند است.
3. ویرایش ادمین روی سرور آینه در حالت STANDALONE و ادغام برگشتی فقط دستی تست شده است.

---

## ۹. نقشه‌ی راه

1. موارد باقی‌مانده‌ی بخش ۸.
2. تست UI خودکار (بالا آمدن اپ بدون صفحه‌ی سفید، مسیر نمونه).
3. دستیار هوشمند هنری (چت).
4. استخراج خودکار اطلاعات از پوستر با مدل بینایی.
5. بسته‌ی موبایل (Capacitor) برای کافه‌بازار و مایکت.
6. رزرو رویداد و کارگاه.
