import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAllowedRequest, isPrimaryAddress } from './gi-relay';

test('only the pages the sync needs can be relayed', () => {
  assert.equal(isAllowedRequest('POST', '/AjaxCalls.asmx/GetMoreEvents'), true);
  assert.equal(isAllowedRequest('GET', '/Gallery/fa/174'), true);
  assert.equal(isAllowedRequest('GET', '/Images/Events/a_1.jpg'), true);
  for (const [m, p] of [['GET', '/AjaxCalls.asmx/GetMoreEvents'], ['POST', '/Gallery/fa/174'], ['GET', '/'], ['GET', '/Images/Events/../x.jpg'], ['GET', '//evil.example/Gallery/fa/1'], ['GET', '/Admin']]) {
    assert.equal(isAllowedRequest(m, p), false, `${m} ${p}`);
  }
});

test('only the primary may call it', () => {
  assert.equal(isPrimaryAddress('1.2.3.4', ['1.2.3.4']), true);
  assert.equal(isPrimaryAddress('::ffff:1.2.3.4', ['1.2.3.4']), true);
  assert.equal(isPrimaryAddress('5.6.7.8', ['1.2.3.4']), false);
  assert.equal(isPrimaryAddress('1.2.3.4', []), false);
});
