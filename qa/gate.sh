#!/usr/bin/env bash
# qa-gate project checks. Keep in step with QA.md.
set -euo pipefail
npm ci
npx tsc --noEmit
npm run build
node scripts/smoke-test.mjs
npx tsx scripts/test-search.ts
npx tsx scripts/test-exhibition-status.ts
npx tsx scripts/test-map-layout.ts
npx tsx scripts/test-mobile-nav.ts
npx tsx scripts/test-search-box.ts
npx tsx scripts/test-my-tour.ts
npx tsx scripts/test-shared-link.ts
npx tsx scripts/test-route-eligibility.ts
npx tsx scripts/test-show-order.ts
npx tsx --test scripts/test-announced.ts
npx tsx --test scripts/test-google-maps.ts
npx tsx --test scripts/test-visit.ts
npx tsx --test scripts/test-closing.ts
npx tsx scripts/test-corrections.ts
npx tsx scripts/test-hours.ts
npx tsx scripts/test-address.ts
npx tsx scripts/test-topic-filter.ts
npx tsx scripts/test-tour-expiry.ts
npx tsx scripts/test-gi-relay.ts
npx tsx scripts/test-instagram-link.ts
npx tsx scripts/test-instagram-popup.ts
npx tsx scripts/test-galleryinfo-api.ts
bash scripts/test-mirror-sync.sh
echo 'qa/gate.sh: all project checks passed'
