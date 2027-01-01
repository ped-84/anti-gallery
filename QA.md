# QA.md — Art Gasht (artgasht.com)

Quality record for this repo under the qa-gate standard (master: ped-84/project-hub `docs/qa-gate`). Baseline added 21 Azar 1405 (2026-12-12). Anything marked "to define" is filled in by the first Level 2 audit; until then it counts as not checked.

## Status
- Activity: active
- ASVS level: L2 (admin panel, ambassador and reporter contact data)
- Last Level 2 audit: none yet
- Gate status: baseline only (compliance + project checks)

## How the gate runs here
- `.github/workflows/qa-gate.yml` runs on every PR, daily, and on demand. Blocking: compliance and `qa/gate.sh`. Report-only until 2027-01-11, then blocking: secret scan.
- `qa/gate.sh`: npm ci, typecheck, production build, backend smoke test (same as ci.yml).
- Production lock: `deploy.yml` runs the `qa-gate` job first and deploys only if it passes. Data-bot commits marked [skip ci] do not run deploy.yml.

## Critical journeys
- Home lists this week's Tehran exhibitions (Persian digits, Tehran only).
- Pick galleries → route by walk or drive → open in Google Maps, Neshan or Waze.
- Ready tour link `?tour=karimkhan&mode=walk` opens the tour directly.
- Shared route link `?g=<ids>&mode=walk` reproduces the same route after refresh.
- A saved tour is still there within 6 days of its last change and empty after.
- The route takes only galleries open today with a current show; every other selected gallery is listed under it with its reason and can be put back.
- The Iran mirror relays only the allow-listed galleryinfo paths, and only to the primary.
- Topic filter on the list: choose a topic → only galleries with a running show of that topic; card and detail show that show; «سایر» keeps the rest.
- Gallery link `?gallery=<id>` opens that gallery (poster, hours, address, directions) and leaves the visitor's tour alone.
- Report a problem (`?report=1`) reaches the bot.
- Hidden admin path: login, edit, soft delete; `/admin` shows the normal site.
- Scheduled sync (galleryinfo, Telegram, darz.art) updates data without overwriting the volume.

## Endpoint inventory
- To define from server.ts. Known: `/health` (public: version, status), `/api/galleries` (public), `/api/sync-status`, admin routes behind ADMIN_PATH and login, `/api/admin/galleryinfo-import` (password).

## Data sources
- galleryinfo.ir API, Telegram @galleryinfo_ir, darz.art; seed `src/data/galleries.json`; server volume is the source of truth.
- galleryinfo is read twice: running shows, and announced shows opening within 7 days.

## Matrix
- Widths 360, 768, 1280; light and dark; RTL (Persian).

## Budgets
- To define after the first Lighthouse and bundle measurement.

## Threat model
- To define in the first Level 2 audit.

## Known gaps (from the baseline)
- No E2E journeys yet (Level 0 CI blueprint not built).
- Data validators run report-only (audit-data.ts).
- CSP is Report-Only.
- No production synthetic monitoring or error beacon.
- Neshan web key `web.cd0b…` is in the client code by design (a web map key must reach the browser). Pedram checked the Neshan panel on 21 Azar 1405: it has no domain restriction. Accepted exception, recorded in `.gitleaksignore`. Mitigation: keep the prepaid credit low and check daily usage in the Neshan panel each week (about 1,200 toman a day on 18 Azar); a sudden jump means the key is being abused, then rotate it. Ask Neshan support whether a referrer or domain lock exists.

- Open, older than 1.255: a manual stop order is lost on reload.

## Escapes
- 11 Dey 1405 (reported by Pedram from his phone): the header and the map tab scrolled away, so the map could not be reached from a long route; route dropdown text was 13px. Lens: navigation on a phone. Test: `scripts/test-mobile-nav.ts` (qa/gate.sh). Fixed in 1.259.
- 10 Dey 1405 (Instagram check of galleries without a show): openings announced for the next day were missing: the sync asked galleryinfo only for running shows, never for «نمایشگاه‌های آینده». Lens: completeness of data. Test: `scripts/test-show-order.ts` (qa/gate.sh). Fixed in 1.256.
- 10 Dey 1405 (independent review of 1.256, before release): an announced show took «این هفته» over, hid a running show with the same title, was listed as on now, and kept its old date when postponed. Lens: state over time. Tests: `scripts/test-announced.ts`, `scripts/test-show-order.ts` (qa/gate.sh). Fixed in 1.256.
- 10 Dey 1405 (likely cause of what was seen on the live site 3 Dey; reproduced locally): a saved or linked tour showed finished shows on its stops, because the route kept the bundled gallery objects after the server list arrived. Lens: stale data on load. Tests: `scripts/test-shared-link.ts` (qa/gate.sh) and `scripts/e2e-links.py`. Fixed in 1.254.
- 10 Dey 1405 (two S2 findings of the 1.254 review): a gallery deleted on the server stayed in a saved tour, and a gallery newer than the bundle could drop out of it on reload. The route is now built from the current list (`splitForRoute`). Test: `scripts/e2e-links.py`. Fixed in 1.255.
- 4 Dey 1405 (opening-day posts): 11 shows had other opening hours in the feed than on the gallery's poster or post, ARTchive's address was an old one, and این/جا's show at باغ‌موزه نگارستان was mapped to the gallery. Lens: data shown to users. Test: `scripts/test-corrections.ts` (qa/gate.sh). Fixed in 1.251.
- 3 Dey 1405: the relayed event list answered the word "user" because it had no visitor cookie. Test: `scripts/test-gi-relay.ts`. Fixed in 1.242.
- 3 Dey 1405 (Pedram, missing shows): galleryinfo had moved its event list to `/API/GetMoreEvents`; the sync kept asking the old address and fell back to Telegram + Darz. Test: `scripts/test-galleryinfo-api.ts` (qa/gate.sh). Fixed in 1.241.
- 3 Dey 1405 (checking outreach links): opening `?g=<one id>` in a browser with a saved 3-stop tour showed «۱ گالری» but kept the old 3-stop route: the route rebuilt on load answered late and overwrote the cleared state. Lens: state on shared links. Tests: `scripts/test-shared-link.ts` (qa/gate.sh) and `scripts/e2e-links.py` (by hand, not in CI yet). Fixed in 1.233.
- 22 Azar 1405 (Antigravity compare): the Iran mirror (artgasht.ir) showed 14 of 163 galleries with old content and 64 instead of 87 active exhibitions: every sync merged the mirror's own file over Frankfurt's (ties and missing `updatedAt` went to the mirror) and `exhibitions_fa.json`, `sync-report.json` and `image_cache/` were never copied. Test: `scripts/test-mirror-sync.sh` (CI and qa/gate.sh). Fixed in the sync scripts (no app version change).
- 22 Azar 1405 (Pedram): on desktop the bottom of the map, with its legend, was cut off: the card had min-height 420px inside a 400px overflow-hidden wrapper. Test: `scripts/test-map-layout.ts` (CI and qa/gate.sh). Fixed in 1.230.
- 21 Azar 1405 (weekly review): about 30 finished shows in the «همه» tab said «در حال برگزاری (تا ۲۱ آبان)» (English «Ongoing»); the card falls back to the last show and the status had no ended state. Test: `scripts/test-exhibition-status.ts` (CI and qa/gate.sh). Fixed in 1.227.
- 21 Azar 1405 (weekly review): search for «کریمخان» found 12 galleries, «کریم‌خان» 24; joined, spaced and ZWNJ spellings did not match each other. Test: `scripts/test-search.ts` (in CI and qa/gate.sh). Fixed in 1.226.
- Bug challenge, 16–20 Azar 1405: about 35 real defects found by three outside testers and fixed in 1.205–1.210. Regression tests still to be written for each; classes: state on refresh/share, contact data inside addresses, open sync endpoint, internal fields in public API, Arabic ی/ک search, SEO tags, security headers.
- 3 Dey 1405 (checking outreach links): the feed spelled the artist of «تروما» as «همید فاتح» and the site showed it. Lens: data shown to users. Test: `scripts/test-corrections.ts` (qa/gate.sh). Fixed in 1.234.
- 2026-12-24 · v1.244 · New shows never arrived automatically: galleryinfo answers the list request with the single word "user" when it has no `Origin` header (a browser sends it, the relay did not). Guard: `scripts/test-gi-relay.ts` checks the header.
- 11 Dey 1405 (reported by Pedram from his phone): the search placeholder was cut on phones and read as a stray hamza. Lens: text on narrow screens. Test: `scripts/test-search-box.ts` (qa/gate.sh). Fixed in 1.260.
- 11 Dey 1405 (reported by Pedram): picking a ready tour replaced his own tour for good. Lens: losing user work. Test: `scripts/test-my-tour.ts` (qa/gate.sh). Fixed in 1.261 («گشت من»).
