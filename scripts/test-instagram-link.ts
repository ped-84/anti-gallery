import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instagramUrl } from '../src/utils/instagram';

test('every Instagram link goes to our page and says where it was clicked', () => {
  const url = new URL(instagramUrl('footer'));
  assert.equal(url.origin + url.pathname, 'https://www.instagram.com/artgasht_com/');
  assert.equal(url.searchParams.get('utm_source'), 'artgasht.com');
  assert.equal(url.searchParams.get('utm_content'), 'footer');
  assert.notEqual(instagramUrl('footer'), instagramUrl('scroll_popup'));
});
