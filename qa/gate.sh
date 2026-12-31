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
npx tsx scripts/test-shared-link.ts
npx tsx scripts/test-route-eligibility.ts
npx tsx scripts/test-show-order.ts
npx tsx --test scripts/test-google-maps.ts
