'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createDb } = require('../server/db');
const createApp = require('../server/app');
const { isInstagramPostUrl, normaliseAccount } = require('../server/instagram');

const ADMIN_KEY = 'test-secret-key';

describe('isInstagramPostUrl', () => {
  test('accepts posts and reels', () => {
    assert.equal(isInstagramPostUrl('https://www.instagram.com/p/DAbc123/'), true);
    assert.equal(isInstagramPostUrl('https://instagram.com/reel/Cx_9-z'), true);
    assert.equal(isInstagramPostUrl('https://www.instagram.com/p/DAbc123/?igsh=xyz'), true);
  });

  test('rejects profiles, http and look-alikes', () => {
    assert.equal(isInstagramPostUrl('https://www.instagram.com/mediamarkt_de/'), false);
    assert.equal(isInstagramPostUrl('http://www.instagram.com/p/X/'), false);
    assert.equal(isInstagramPostUrl('https://evil.com/instagram.com/p/X'), false);
    assert.equal(isInstagramPostUrl(undefined), false);
  });
});

describe('normaliseAccount', () => {
  test('strips @ and spaces', () => {
    assert.equal(normaliseAccount(' @MediaMarkt_DE '), 'MediaMarkt_DE');
  });

  test('rejects invalid handles', () => {
    assert.equal(normaliseAccount('media markt'), null);
    assert.equal(normaliseAccount(''), null);
    assert.equal(normaliseAccount(undefined), null);
  });
});

describe('POST /api/admin/contests/instagram', () => {
  let server, base, db;

  const VALID = {
    url: 'https://www.instagram.com/p/DAbc123/', account: '@mediamarkt_de',
    title: 'Sony Kopfhörer gewinnen', cat: 'handy', deadline: '2099-12-31',
    steps: ['like', 'comment'], verified: true,
  };

  before(() => {
    process.env.ADMIN_KEY = ADMIN_KEY;
    db = createDb(':memory:', { seed: [] });
    server = createApp(db).listen(0);
    base = `http://localhost:${server.address().port}`;
  });
  after(() => new Promise(r => server.close(r)));

  const post = (body, auth = true) => fetch(`${base}/api/admin/contests/instagram`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${ADMIN_KEY}` } : {}) },
    body: JSON.stringify(body),
  });

  test('creates an instagram contest owned by admin', async () => {
    const res = await post(VALID);
    assert.equal(res.status, 201);
    const { id } = await res.json();
    const r = db.prepare('SELECT * FROM contests WHERE id = ?').get(id);
    assert.equal(r.platform, 'instagram');
    assert.equal(r.source, 'admin');
    assert.equal(r.is_real, 1);
    assert.equal(r.sponsor, '@mediamarkt_de');
    assert.equal(r.ig_account, 'mediamarkt_de');
    assert.equal(r.steps, '["like","comment"]');
  });

  test('rejects a profile link', async () => {
    const res = await post({ ...VALID, title: 'P', url: 'https://www.instagram.com/mediamarkt_de/' });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'Bitte den Link zu einem Instagram-Beitrag oder Reel angeben.');
  });

  test('requires the verified confirmation', async () => {
    const res = await post({ ...VALID, title: 'V', verified: false });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'Bitte bestätigen, dass der Account verifiziert ist.');
  });

  test('rejects when only unknown steps are given', async () => {
    const res = await post({ ...VALID, title: 'S', steps: ['share'] });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'Mindestens einen Teilnahme-Schritt auswählen.');
  });

  test('rejects an invalid account', async () => {
    const res = await post({ ...VALID, title: 'A', account: 'media markt' });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'Ungültiger Instagram-Account.');
  });

  test('rejects a non-ISO deadline', async () => {
    const res = await post({ ...VALID, title: 'D', deadline: '24.12.2099' });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'Titel, Kategorie und Teilnahmeschluss (JJJJ-MM-TT) sind Pflicht.');
  });

  test('requires auth', async () => {
    const res = await post(VALID, false);
    assert.equal(res.status, 401);
  });

  test('public API exposes platform and parsed steps', async () => {
    db.prepare(`INSERT INTO contests (title, cat, deadline, sponsor, url, is_real)
                VALUES ('Web Eintrag', 'reise', '2099-12-31', 'S', 'https://a.de/x', 1)`).run();
    const data = await (await fetch(`${base}/api/contests`)).json();
    const ig  = data.active.find(c => c.title === VALID.title);
    const web = data.active.find(c => c.title === 'Web Eintrag');
    assert.equal(ig.platform, 'instagram');
    assert.deepEqual(ig.steps, ['like', 'comment']);
    assert.equal(ig.ig_account, 'mediamarkt_de');
    assert.equal(web.platform, 'web');
    assert.deepEqual(web.steps, []);
  });

  test('broken steps JSON yields an empty list instead of an error', async () => {
    db.prepare(`INSERT INTO contests (title, cat, deadline, sponsor, url, is_real, platform, steps)
                VALUES ('Kaputt', 'reise', '2099-12-31', 'S', 'https://www.instagram.com/p/K/', 1, 'instagram', '{kaputt')`).run();
    const res = await fetch(`${base}/api/contests`);
    assert.equal(res.status, 200);
    const row = (await res.json()).active.find(c => c.title === 'Kaputt');
    assert.deepEqual(row.steps, []);
  });
});

describe('instagram rows in the generic admin routes', () => {
  let server, base, db, igId;

  before(async () => {
    process.env.ADMIN_KEY = ADMIN_KEY;
    db = createDb(':memory:', { seed: [] });
    server = createApp(db).listen(0);
    base = `http://localhost:${server.address().port}`;
    const res = await fetch(`${base}/api/admin/contests/instagram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ADMIN_KEY}` },
      body: JSON.stringify({
        url: 'https://www.instagram.com/p/EDIT1/', account: 'brand', title: 'IG Edit',
        cat: 'handy', deadline: '2099-12-31', steps: ['like'], verified: true,
      }),
    });
    igId = (await res.json()).id;
  });
  after(() => new Promise(r => server.close(r)));

  const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${ADMIN_KEY}` };
  const put = url => fetch(`${base}/api/admin/contests/${igId}`, {
    method: 'PUT', headers: auth,
    body: JSON.stringify({ title: 'IG Edit', cat: 'handy', deadline: '2099-12-31', sponsor: '@brand', url, is_real: 1, active: 1 }),
  });

  test('PUT rejects a profile link for an instagram row', async () => {
    const res = await put('https://www.instagram.com/brand/');
    assert.equal(res.status, 400);
    assert.equal(db.prepare('SELECT url FROM contests WHERE id = ?').get(igId).url, 'https://www.instagram.com/p/EDIT1/');
  });

  test('PUT keeps a valid post link for an instagram row', async () => {
    const res = await put('https://www.instagram.com/p/EDIT2/');
    assert.equal(res.status, 200);
  });

  test('instagram rows cannot be favorites', async () => {
    const res = await fetch(`${base}/api/admin/contests/${igId}/favorite`, {
      method: 'PATCH', headers: auth, body: JSON.stringify({ is_favorite: 1 }),
    });
    assert.equal(res.status, 400);
    assert.equal(db.prepare('SELECT is_favorite FROM contests WHERE id = ?').get(igId).is_favorite, 0);
  });
});

describe('isInstagramPostUrl – other share formats', () => {
  test('accepts post links that include the account and tv links', () => {
    assert.equal(isInstagramPostUrl('https://www.instagram.com/mediamarkt_de/p/DAbc123/'), true);
    assert.equal(isInstagramPostUrl('https://www.instagram.com/mediamarkt_de/reel/DAbc123/'), true);
    assert.equal(isInstagramPostUrl('https://www.instagram.com/tv/DAbc123/'), true);
  });
});
