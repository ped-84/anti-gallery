import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAllowedRequest, isPrimaryAddress, relayHeaders, visitorCookie } from './gi-relay';

test('only the pages the sync needs can be relayed', () => {
  assert.equal(isAllowedRequest('POST', '/API/GetMoreEvents'), true);
  assert.equal(isAllowedRequest('GET', '/Gallery/fa/174'), true);
  assert.equal(isAllowedRequest('GET', '/Images/Events/a_1.jpg'), true);
  for (const [m, p] of [['GET', '/API/GetMoreEvents'], ['POST', '/Gallery/fa/174'], ['GET', '/'], ['GET', '/Images/Events/../x.jpg'], ['GET', '//evil.example/Gallery/fa/1'], ['GET', '/Admin']]) {
    assert.equal(isAllowedRequest(m, p), false, `${m} ${p}`);
  }
});

test('only the primary may call it', () => {
  assert.equal(isPrimaryAddress('1.2.3.4', ['1.2.3.4']), true);
  assert.equal(isPrimaryAddress('::ffff:1.2.3.4', ['1.2.3.4']), true);
  assert.equal(isPrimaryAddress('5.6.7.8', ['1.2.3.4']), false);
  assert.equal(isPrimaryAddress('1.2.3.4', []), false);
});

test('the list is asked for with the cookies of the events page', async () => {
  const get = (async (url: string) => {
    assert.match(String(url), /\/Events\/fa$/);
    const h = new Headers();
    h.append('set-cookie', 'ASP.NET_SessionId=abc; path=/; HttpOnly');
    h.append('set-cookie', 'v=1; path=/');
    return new Response('ok', { headers: h });
  }) as typeof fetch;
  assert.equal(await visitorCookie(get), 'ASP.NET_SessionId=abc; v=1');
});

test('the list request says which site it comes from, as a browser does', () => {
  // without Origin galleryinfo answers the single word "user" even with the right cookie
  const post = relayHeaders('POST', 'ASP.NET_SessionId=abc');
  assert.equal(post.Origin, 'https://galleryinfo.ir');
  assert.equal(post.Cookie, 'ASP.NET_SessionId=abc');
  assert.equal(relayHeaders('GET', '').Origin, undefined);
});
