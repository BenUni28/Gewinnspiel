'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createDb } = require('../server/db');
const { syncQueue } = require('../server/sync');
const { classifyResponse, runLinkCheck } = require('../server/linkcheck');

const URL_ = 'https://shop.de/aktion';
const cls = (status, location = null, error = null, url = URL_) =>
  classifyResponse({ url, status, location, error });

describe('classifyResponse', () => {
  test('2xx is ok', () => {
    assert.deepEqual(cls(200), { checkStatus: 'ok:200', deactivate: false });
  });

  test('404 and 410 are dead', () => {
    assert.deepEqual(cls(404), { checkStatus: 'dead:404', deactivate: true });
    assert.deepEqual(cls(410), { checkStatus: 'dead:410', deactivate: true });
  });

  test('bot protection and server errors are unknown', () => {
    assert.deepEqual(cls(403), { checkStatus: 'unknown:403', deactivate: false });
    assert.equal(cls(429).checkStatus, 'unknown:429');
    assert.equal(cls(503).checkStatus, 'unknown:503');
  });

  test('timeout is unknown', () => {
    assert.deepEqual(cls(null, null, 'timeout'), { checkStatus: 'unknown:timeout', deactivate: false });
  });

  test('redirect to homepage of same host is dead', () => {
    assert.equal(cls(301, '/').checkStatus, 'dead:homepage-redirect');
    assert.equal(cls(301, '/').deactivate, true);
    assert.equal(cls(302, 'https://www.shop.de/de/').checkStatus, 'dead:homepage-redirect');
    assert.equal(cls(302, '/de-de/').checkStatus, 'dead:homepage-redirect');
    assert.equal(cls(302, '/home').checkStatus, 'dead:homepage-redirect');
  });

  test('redirect to a specific page is kept', () => {
    assert.deepEqual(cls(301, '/gewinnspiel-2027'), { checkStatus: 'redirect:301', deactivate: false });
  });

  test('redirect to the homepage of another host is kept', () => {
    assert.equal(cls(301, 'https://partner.de/').checkStatus, 'redirect:301');
  });

  test('campaign living at a domain root is not a homepage redirect', () => {
    const url = 'https://adventskalender.hessnatur.com';
    assert.equal(cls(301, '/de/', null, url).checkStatus, 'redirect:301');
  });

  test('redirect that keeps a query string is not a homepage redirect', () => {
    assert.equal(cls(302, '/?cid=42&s=1').checkStatus, 'redirect:302');
  });
});

function fakeResponse(status, location = null) {
  return { status, headers: { get: h => (h.toLowerCase() === 'location' ? location : null) } };
}

function dbWith(entries) {
  const db = createDb(':memory:', { seed: [] });
  syncQueue(db, entries, { today: '2026-12-15' });
  return db;
}

const BASE = { cat: 'reise', deadline: '2099-12-31', sponsor: 'S', is_real: 1 };
const row = (db, title) => db.prepare('SELECT active, check_status FROM contests WHERE title = ?').get(title);

describe('runLinkCheck', () => {
  test('first dead result only marks the entry as suspect', async () => {
    const db = dbWith([{ ...BASE, title: 'Verdacht', url: 'https://a.de/tot' }]);
    const res = await runLinkCheck(db, { fetchImpl: async () => fakeResponse(404) });
    assert.deepEqual(row(db, 'Verdacht'), { active: 1, check_status: 'suspect:404' });
    assert.equal(res.suspect, 1);
    assert.equal(res.dead, 0);
  });

  test('ok result clears a suspect mark', async () => {
    const db = dbWith([{ ...BASE, title: 'Erholt', url: 'https://a.de/x' }]);
    await runLinkCheck(db, { fetchImpl: async () => fakeResponse(404) });
    await runLinkCheck(db, { fetchImpl: async () => fakeResponse(200) });
    assert.deepEqual(row(db, 'Erholt'), { active: 1, check_status: 'ok:200' });
    await runLinkCheck(db, { fetchImpl: async () => fakeResponse(404) });
    assert.deepEqual(row(db, 'Erholt'), { active: 1, check_status: 'suspect:404' });
  });

  test('second consecutive dead result deactivates 404 and keeps 403', async () => {
    const db = dbWith([
      { ...BASE, title: 'Tot', url: 'https://a.de/tot' },
      { ...BASE, title: 'Geschuetzt', url: 'https://b.de/x' },
    ]);
    const fetchImpl = async url => fakeResponse(url.includes('tot') ? 404 : 403);
    await runLinkCheck(db, { fetchImpl });
    const res = await runLinkCheck(db, { fetchImpl });

    assert.deepEqual(row(db, 'Tot'), { active: 0, check_status: 'dead:404' });
    assert.deepEqual(row(db, 'Geschuetzt'), { active: 1, check_status: 'unknown:403' });
    assert.equal(res.checked, 2);
    assert.equal(res.dead, 1);
    assert.equal(res.unknown, 1);
  });

  test('treats thrown fetch as unknown:error and keeps entry active', async () => {
    const db = dbWith([{ ...BASE, title: 'Netzfehler', url: 'https://c.de/x' }]);
    const fetchImpl = async () => { throw new TypeError('fetch failed'); };
    await runLinkCheck(db, { fetchImpl });
    assert.deepEqual(row(db, 'Netzfehler'), { active: 1, check_status: 'unknown:error' });
  });

  test('does not probe instagram entries', async () => {
    const db = dbWith([{ ...BASE, title: 'Web', url: 'https://w.de/x' }]);
    db.prepare(`INSERT INTO contests (title, cat, deadline, sponsor, url, is_real, platform, source)
                VALUES ('IG', 'reise', '2099-12-31', '@a', 'https://www.instagram.com/p/X/', 1, 'instagram', 'admin')`).run();
    const called = [];
    await runLinkCheck(db, { fetchImpl: async url => { called.push(url); return fakeResponse(200); } });
    assert.deepEqual(called, ['https://w.de/x']);
    assert.equal(row(db, 'IG').check_status, null);
  });

  test('sync keeps link-check deactivation', async () => {
    const queue = [{ ...BASE, title: 'Bleibt aus', url: 'https://d.de/x' }];
    const db = dbWith(queue);
    await runLinkCheck(db, { fetchImpl: async () => fakeResponse(404) });
    await runLinkCheck(db, { fetchImpl: async () => fakeResponse(404) });
    syncQueue(db, queue, { today: '2026-12-15' });
    assert.equal(row(db, 'Bleibt aus').active, 0);
  });
});
