'use strict';
// Forked by server.ts: fill uncached galleryinfo posters from darz.art / Telegram (see fill-posters-darz.cjs).
const path = require('path');
const { fillMissingPostersFromDarz } = require('./fill-posters-darz.cjs');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fillMissingPostersFromDarz({
  galleriesFile: path.join(DATA_DIR, 'galleries.json'),
  cacheDir: path.join(DATA_DIR, 'image_cache')
})
  .then((r) => process.exit(0))
  .catch((e) => {
    console.error('[DarzPosters] failed', e && e.message);
    process.exit(1);
  });
