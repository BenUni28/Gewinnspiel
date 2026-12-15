'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { createDb } = require('../server/db');
const { syncQueue, isHttpUrl } = require('../server/sync');

const TODAY = '2026-12-15';
const OPTS  = { today: TODAY };

const ENTRY = {
  title: 'Sync Contest', cat: 'reise', value_eur: 500, deadline: '2099-12-31',
  sponsor: 'Sponsor', description: 'Desc', url: 'https://example.com/win', is_real: 1,
};

const freshDb = () => createDb(':memory:', { seed: [] });
const row = (db, title) => db.prepare('SELECT * FROM contests WHERE title = ?').get(title);

describe('syncQueue', () => {
  test("inserts new queue entries with source='queue'", () => {
    const db = freshDb();
    const res = syncQueue(db, [ENTRY], OPTS);
    const r = row(db, ENTRY.title);
    assert.equal(r.source, 'queue');
    assert.equal(r.active, 1);
    assert.equal(res.added, 1);
  });

  test('updates url and deadline of existing queue entry', () => {
    const db = freshDb();
    syncQueue(db, [ENTRY], OPTS);
    const res = syncQueue(db, [{ ...ENTRY, url: 'https://example.com/neu', deadline: '2099-06-30' }], OPTS);
    const r = row(db, ENTRY.title);
    assert.equal(r.url, 'https://example.com/neu');
    assert.equal(r.deadline, '2099-06-30');
    assert.equal(res.updated, 1);
  });

  test('deactivates queue entries missing from queue', () => {
    const db = freshDb();
    const a = { ...ENTRY, title: 'A' };
    const b = { ...ENTRY, title: 'B' };
    syncQueue(db, [a, b], OPTS);
    const res = syncQueue(db, [a], OPTS);
    assert.equal(row(db, 'B').active, 0);
    assert.equal(row(db, 'A').active, 1);
    assert.equal(res.deactivated, 1);
  });

  test("never touches source='admin' rows", () => {
    const db = freshDb();
    db.prepare(`INSERT INTO contests (title, cat, deadline, sponsor, url, is_real, source)
                VALUES (?, 'reise', '2099-12-31', 'S', 'https://admin.de/x', 1, 'admin')`).run(ENTRY.title);
    db.prepare(`INSERT INTO contests (title, cat, deadline, sponsor, url, is_real, source)
                VALUES ('Admin Only', 'reise', '2099-12-31', 'S', 'https://admin.de/y', 1, 'admin')`).run();
    syncQueue(db, [ENTRY], OPTS);
    assert.equal(row(db, ENTRY.title).url, 'https://admin.de/x');
    assert.equal(row(db, 'Admin Only').active, 1);
  });

  test('does not reactivate entry with past deadline', () => {
    const db = freshDb();
    const past = { ...ENTRY, deadline: '2026-12-01' };
    syncQueue(db, [past], OPTS);
    db.prepare('UPDATE contests SET active = 0 WHERE title = ?').run(past.title);
    syncQueue(db, [past], OPTS);
    assert.equal(row(db, past.title).active, 0);
  });

  test('does not reactivate dead-checked entry unless url changed', () => {
    const db = freshDb();
    syncQueue(db, [ENTRY], OPTS);
    db.prepare("UPDATE contests SET active = 0, check_status = 'dead:404' WHERE title = ?").run(ENTRY.title);

    syncQueue(db, [ENTRY], OPTS);
    assert.equal(row(db, ENTRY.title).active, 0);

    syncQueue(db, [{ ...ENTRY, url: 'https://example.com/korrigiert' }], OPTS);
    const r = row(db, ENTRY.title);
    assert.equal(r.active, 1);
    assert.equal(r.check_status, null);
  });

  test('skips non-http urls', () => {
    const db = freshDb();
    const res = syncQueue(db, [{ ...ENTRY, url: 'javascript:alert(1)' }], OPTS);
    assert.equal(row(db, ENTRY.title), undefined);
    assert.equal(res.skipped, 1);
  });

  test('skips entries whose deadline is not an ISO date', () => {
    const db = freshDb();
    const res = syncQueue(db, [{ ...ENTRY, deadline: '24.12.2026' }], OPTS);
    assert.equal(row(db, ENTRY.title), undefined);
    assert.equal(res.skipped, 1);
  });

  test('skips instagram urls from the queue', () => {
    const db = freshDb();
    const res = syncQueue(db, [{ ...ENTRY, url: 'https://www.instagram.com/p/X/' }], OPTS);
    assert.equal(row(db, ENTRY.title), undefined);
    assert.equal(res.skipped, 1);
  });

  test('first occurrence wins for duplicate titles in queue', () => {
    const db = freshDb();
    syncQueue(db, [ENTRY, { ...ENTRY, url: 'https://example.com/zweite' }], OPTS);
    const n = db.prepare('SELECT COUNT(*) AS n FROM contests WHERE title = ?').get(ENTRY.title).n;
    assert.equal(n, 1);
    assert.equal(row(db, ENTRY.title).url, ENTRY.url);
  });
});

describe('isHttpUrl', () => {
  test('accepts http and https', () => {
    assert.equal(isHttpUrl('https://a.de/x'), true);
    assert.equal(isHttpUrl('http://a.de'), true);
  });

  test('rejects other schemes and junk', () => {
    for (const u of ['javascript:alert(1)', 'data:text/html,x', '', '#', undefined]) {
      assert.equal(isHttpUrl(u), false, String(u));
    }
  });
});
