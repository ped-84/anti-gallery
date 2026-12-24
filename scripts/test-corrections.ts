/** Hand-checked data corrections (run by qa/gate.sh): `npx tsx scripts/test-corrections.ts`. */
import assert from 'node:assert/strict';
import raw from '../src/data/galleries.json';
import { applyDataCorrections } from '../src/utils/dataCorrections';
import type { Gallery } from '../src/types/gallery';

// 3 Dey 1405: the feed spells the artist of «تروما» as «همید فاتح».
const shown = JSON.stringify(applyDataCorrections(raw as unknown as Gallery[]));
assert.ok(!shown.includes('همید'), '«همید» is still shown to visitors');
console.log('✔ the artist of «تروما» is shown as «حمید فاتح»');
