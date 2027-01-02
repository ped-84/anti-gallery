# CLAUDE.md — آرت‌گشت

Read `PROJECT_HANDOFF.md` first; it is the single source of truth (architecture, rules, deploy, known issues). Keep it current when the code changes.

## Non-negotiables
- Version bump of exactly +0.001 for every app-code change, in all five places (`Header.tsx` APP_VERSION, `public/sw.js` CACHE_NAME, `server.ts` version ×2, `public/manifest.json` id, `index.html` `?v=`). Docs/CI-only changes do not bump.
- UI shows Tehran only; never delete other cities from data.
- Persian digits via `toPersianDigits()`; fonts Shabnam FD (fa) + Ubuntu (latin), self-hosted.
- No runtime external dependencies (fonts, CDNs, scripts). Must work on Iran's national intranet.
- Never native `<select>`; use `ClayDropdown`.
- Rules of Hooks: no hook after a conditional return.
- No `filter: drop-shadow` on animated/offset-path elements (caused the v1.163 white screen).
- Server data on the volume is the source of truth; never overwrite it from the bundled seed. Deletes are soft (`deleted: true`).
- Runtime `dependencies` are only what `server.ts`/scripts need at runtime (express, tsx). Everything for the frontend build goes in `devDependencies`.
- Talk to the user (Pedram) in Farsi.

## Workflow
- Never push to `main` directly: pushing `main` deploys to production (artgasht.com).
- Work on a branch → `npx tsc --noEmit` → `npm run build` → check the UI in a browser (screenshot, light + dark, mobile width) → open a PR. `ci.yml` re-runs typecheck + build + `scripts/smoke-test.mjs` (backend) + a production Docker image boot check on the PR.
- Claude merges its own PR once CI is green (Pedram's decision, 16 Azar 1405: he does not want to merge by hand). Merging deploys to production, so only merge work that was tested as above and that Pedram asked for or agreed to in the chat. Then verify `https://artgasht.com/health` shows the new version; if the deploy fails or the site breaks, say so at once. Still stop and ask before anything irreversible (deleting data, DNS, payments, messages to other people).
- The data bot commits to `main` with `[skip ci]`; rebase on `main` before opening a PR.

## Documents go to Pedram's Google Drive

Every document you create for Pedram (plans, specs, reports, handoffs, decision records, sheets) is created in his Google Drive, account p.e.maleki@gmail.com, inside this project's folder under «AI product»: https://drive.google.com/drive/folders/1XmsTd7H_uXOP_VRjRtv5rNxsmMKLK9tZ
Create it as a Google Doc or Sheet there, not in My Drive root and not only as a local or repository file. Then add its link to this project's `docs` in ped-84/project-hub data/projects.json. If this chat has no Google Drive access, say so in one line instead of saving it somewhere else.

## Lessons from incidents (keep adding)
Standing rule (Pedram, 11 Dey 1405): after every incident or surprising bug, add one line here in the same PR as the fix: what broke, why, and the rule that prevents it. Never delete old lines; edit one only if the rule changed.

- 2026-12-24 · v1.233 · A shared link with one gallery kept the visitor's old route: the async route rebuild on load answered late and overwrote the new state. Rule: an async result is applied only if nothing newer replaced the selection it was built for (same selection array for the restore, `isRouteForSelection` with the builder's known ids otherwise), and a gallery link is handled only after the server list settled; `scripts/test-shared-link.ts` must pass in CI, run `scripts/e2e-links.py` when links or route loading change.

- 2026-12-24 · v1.234 · An artist's name from the feed was misspelled («همید» for «حمید») and was about to be linked in a message to that gallery. Rule: before a link to a gallery page goes to anyone, read the names, hours and address on that page; wrong feed values go into `src/data/corrections.ts`.
- 2026-12-13 · scripts · Iran mirror kept 14 stale galleries and 64 instead of 87 exhibitions: `sync-pull.sh` merged the local `galleries.json` over Frankfurt's every 5 min (ties to local) and never copied `exhibitions_fa.json`, `sync-report.json`, `image_cache/`. Rule: a mirror replaces data from Frankfurt; local edits survive only while `galleries.standalone-base.json` exists (set by `mirror-mode.sh standalone`), and only if strictly newer; `scripts/test-mirror-sync.sh` must pass in CI.
- 2026-12-13 · v1.229 · Map legend half cut off on desktop: card `min-h-[420px]` inside a 400px `overflow-hidden` wrapper. Rule: a child's min-height must never exceed its clipping parent at any breakpoint; `scripts/test-map-layout.ts` must pass in CI.
- 2026-12-12 · v1.227 · ~30 finished shows said «در حال برگزاری» in the «همه» tab: GalleryCard falls back to `exhibitions[0]` and getExhibitionStatus had no ended state. Rule: every status function returns `ended` for a past end date; `scripts/test-exhibition-status.ts` must pass in CI.
- 2026-12-12 · v1.226 · Search «کریمخان» found half of «کریم‌خان» (12 vs 24): ZWNJ became a space but joined and spaced forms never met. Rule: search compares text and query with spaces removed (`searchIncludes`, `matchesAtWordStart`); `scripts/test-search.ts` must pass in CI.
- 2026-12-11 · v1.222 · New posters blank (16 cards, 502 from `/api/image-proxy`). Frankfurt cannot reach galleryinfo.ir and the bridge sent text only. Rule: any new data from galleryinfo must bring its images through a path that runs inside Iran (bridge with `posters`, or the relay); after each sync check `/api/missing-posters` is empty or near empty.
- 2026-12-11 · v1.223 · The bridge fix still needed Pedram inside Iran. Rule: a data problem must have an automatic path that runs without him; posters now also come from darz.art and Telegram (`scripts/fill-posters-darz.cjs`, at start, after each sync, every 6 h).
- 2026-12-11 · v1.224 · 9 posters had no source reachable from Frankfurt. Fix: fetched them from galleryinfo.ir through the built-in browser on Pedram's computer (inside Iran) and bundled them as `public/assets/events/gi/Event_<id>.jpg`; `/api/image-proxy` serves a bundled file before trying upstream. Rule: when posters are missing and the built-in browser is reachable, do this yourself instead of asking Pedram.
- 2026-12-11 · Cache key of `/api/image-proxy` keeps a `#fragment` in the file extension (`.jpg#zsi`). Rule: anything that writes into the image cache must use the exact same key function as the proxy (`imageCachePathFor`).
- 2026-12-08 · v1.214 · Only one ready tour showed: walking tours came from 5 keyword templates only. Rule: tour building must not depend on address keywords alone; check tour counts for both travel modes with real data before shipping.
- 2026-12-10 · Search sat below a 530 px map placeholder (y≈1016 px). Rule: on a UI change, check where the primary controls land on a 1487×602 and a 375×812 viewport.
- 2026-12-14 · v1.232 · The ambassador bot sent Pedram the same unchanged report every night although the programme had stalled. Rule: automatic messages to Pedram go out only when something changed or a decision is needed; an unchanged report is noise.
- 2026-12-24 · v1.235 · The site showed the opening-night hours of a show as the gallery's visiting hours (17 of 24 checked galleries wrong, closed days ignored) and linked 21 galleries' Instagram to the data source. Rule: visiting hours come only from the hand-checked `GALLERY_HOURS` (else «تأیید نشده»), and nothing about the data source is linked or named to visitors; `scripts/test-hours.ts` must pass in CI. Server code may import from `src/data` only (the image has no other `src` folder).
- 2026-12-24 · v1.241 · New shows were missing for weeks: galleryinfo moved its list to `/API/GetMoreEvents` and the failure was blamed on reachability without reading the error. Rule: when the direct source fails, read `upstreamError` in `/api/sync-status` first; a fallback is never the explanation.
- 2026-12-24 · v1.244 · The event list stayed refused through three releases because each guess was deployed to be tested. galleryinfo needs the visitor cookie **and** the `Origin` header. Rule: when an outside site refuses our server, reproduce the request in a temporary GitHub Actions run and change one header at a time before shipping a fix.
- 2026-12-31 · v1.254 · Route stops showed finished shows: a route built from the bundled list kept those gallery objects after the server list arrived. Rule: anything that keeps gallery objects in state takes them again when the list is replaced (`withFreshStops`); run `scripts/e2e-links.py` when route loading changes.
- 2026-12-31 · v1.258 · Two 11 Dey openings showed feed data that differed from their posters (Shirin's Friday hours, the Ev show title). Rule: before posting about openings, read every poster and put the differences in `corrections.ts` with a test.
- 2027-01-01 · v1.259 · On phones the header and the «فهرست / نقشه و مسیر» tabs scrolled away, so the map could not be reached from the route list: `overflow-x-hidden` on the app root turned it into a scroll container and silently disabled every `sticky`. Rule: clip sideways overflow with `overflow-x-clip`, and on a UI change scroll to the bottom at phone width and look; `scripts/test-mobile-nav.ts` must pass in CI.
- 2027-01-01 · v1.260 · The search placeholder was cut on every phone and half a letter looked like a hamza: a long sentence plus room reserved for a button that was not shown. Rule: a placeholder must fit whole at 320px, and room for a control is reserved only while the control exists; `scripts/test-search-box.ts` must pass in CI.
- 2027-01-01 · v1.261 · Picking a ready tour silently replaced the visitor's own tour and nothing could bring it back. Rule: anything that replaces what the visitor built (ready tour, shared link, a new source) keeps their copy in `utils/myTour` (`setTourSource('ready')`), and an edit to a borrowed tour never overwrites it; `scripts/test-my-tour.ts` must pass in CI.
- 2027-01-02 · v1.262 · A gallery added from the darz fallback had no address: its card was blank and the audit stayed red for a day. Rule: publish only an address the gallery itself gives; if it gives none, say so in `corrections.ts` (never copy an old directory address), and read the audit after a fallback adds a gallery.
- 2027-01-02 · v1.263 · The address clean-up put a space inside Persian numbers («پلاک ۴۰» showed as «پلاک ۴ ۰») on 61 of the 182 live records: the range `\u0600-\u06FF` also holds the digits, and no check compared numbers before and after. Rule: a regex that means «Persian letter» leaves out digits, and `scripts/test-address.ts` checks that no shipped address gains a number.
- Verification limits: the Claude shell cannot reach artgasht.com or galleryinfo.ir (proxy); WebFetch cannot fetch images. To test the live site from outside, use a GitHub Actions run (and delete the temporary branch afterwards).
- 4 Dey 1405: opening hours and ARTchive's address from the feed were posted on Instagram and shown on the site, and were wrong. Rule: before publishing an hour or address, check it against the gallery's own poster, post or site; a feed or directory is not proof. Fixes go in `src/data/corrections.ts`.

## Quality gate (qa-gate, mandatory since 21 Azar 1405)
- Follow the qa-gate skill. Master copy: ped-84/project-hub `docs/qa-gate` (read it if your copy is older).
- Before coding, classify the change S, M or L and meet that tier's gate. No merge without it.
- No campaign, launch, paid testing or bug bounty without a passing Level 2 audit finished at least 72 hours before.
- `QA.md` is this repo's quality record (journeys, endpoints, data, budgets, escapes). `qa/gate.sh` is what the `qa-gate` CI job runs. Never weaken, skip or bypass the gate to get a change out; fix the cause.
- Every bug found outside the gate gets a failing test first, then the fix, then a line under Escapes in `QA.md`.
- Merge permission (Pedram, 21 Azar 1405): Claude may merge its own qa-gate PRs (changes only to qa-gate.yml, QA.md, qa/gate.sh and this qa-gate rule text) once CI is green, without asking. App code still follows this repo's own merge rule. ViraChef ships only through its release process.

## Design first (product-design-coverage, mandatory since 23 Azar 1405)
- Follow the product-design-coverage skill. Master copy: ped-84/project-hub `docs/design-coverage` (read it if your copy is older).
- Tier M and L changes that touch what people see or do: design first. Map the flows, run every scenario lens, design every state, run the probe (`docs/design-coverage/scripts/ui_probe.py` in project-hub), then show Pedram the coverage table and the decisions with your recommendation. No code before he approves the design.
- Tier S (copy, colour, spacing): visual QA and the probe only.
- After the build and before merge or release: compare the build with the approved design (step 11 of the skill), then meet the qa-gate tier.
- Every design defect that reaches Pedram or users becomes a line in project-hub `docs/design-coverage/references/lessons.md`, and a probe check where a machine can see it.
