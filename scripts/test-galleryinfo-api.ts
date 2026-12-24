import assert from 'node:assert/strict';
import { test } from 'node:test';
import api from './galleryinfo-api.cjs';
import { isAllowedRequest } from './gi-relay';

test('every shape of the event list is read, anything else is refused', () => {
  const one = [{ Id: 21791 }];
  for (const body of [one, JSON.stringify(one), { d: one }]) assert.deepEqual(api.parseEvents(JSON.stringify(body)), one);
  for (const body of ['<!DOCTYPE html>', '{}', '{"error":"x"}', 'null']) assert.throws(() => api.parseEvents(body), body);
});

test('the mirror relays the address the sync asks for', () => {
  assert.equal(api.EVENTS_PATH, '/API/GetMoreEvents');
  assert.equal(isAllowedRequest('POST', api.EVENTS_PATH), true);
});
