'use strict';

const { Router } = require('express');
const fs   = require('fs');
const path = require('path');
const { isHttpUrl } = require('../sync');
const { validateInstagramContest, isInstagramPostUrl } = require('../instagram');

const REPORTS_DIR = path.join(__dirname, '..', '..', 'agent-reports');

module.exports = function adminRouter(db) {
  const router = Router();

  // ── Helpers ───────────────────────────────────────────────────────────────

  function requireAdmin(req, res, next) {
    const header = req.headers['authorization'] || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token || token !== process.env.ADMIN_KEY) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    next();
  }

  function parseId(params) {
    const id = parseInt(params.id, 10);
    return Number.isInteger(id) ? id : null;
  }

  const activeFavCount = () =>
    db.prepare('SELECT COUNT(*) AS n FROM contests WHERE is_favorite = 1 AND active = 1').get().n;

  function normaliseContest(body) {
    return {
      value_eur:   body.value_eur ?? null,
      icon:        body.icon || '🎁',
      description: body.description || '',
      url:         body.url || '#',
      is_real:     body.is_real ? 1 : 0,
      is_favorite: body.is_favorite ? 1 : 0,
      draw_date:   body.draw_date || null,
    };
  }

  // Returns an error message when the body carries a non-http(s) link, else null.
  function invalidUrl(body) {
    const url = body.url;
    if (!url || url === '#' || isHttpUrl(url)) return null;
    return 'URL muss mit http:// oder https:// beginnen.';
  }

  const platformOf = id =>
    (db.prepare('SELECT platform FROM contests WHERE id = ?').get(id) || {}).platform;

  router.use(requireAdmin);

  // GET /api/admin/contests — list all (incl. inactive), sorted by priority
  router.get('/contests', (_req, res) => {
    res.json(db.prepare(`
      SELECT * FROM contests
      ORDER BY
        CASE WHEN is_favorite = 1 AND active = 1 THEN 0
             WHEN active = 1                      THEN 1
             ELSE                                      2
        END ASC,
        cat ASC,
        deadline ASC
    `).all());
  });

  // POST /api/admin/contests — create
  router.post('/contests', (req, res) => {
    const { title, cat, deadline, sponsor } = req.body;

    if (!title || !cat || !deadline || !sponsor) {
      return res.status(400).json({ error: 'title, cat, deadline, sponsor are required' });
    }

    const urlError = invalidUrl(req.body);
    if (urlError) return res.status(400).json({ error: urlError });

    if (req.body.is_favorite && activeFavCount() >= 3) {
      return res.status(400).json({ error: 'Maximal 3 Favoriten erlaubt.' });
    }

    const info = db.prepare(`
      INSERT INTO contests (title, cat, value_eur, icon, deadline, sponsor, description, url, is_real, is_favorite, draw_date, source)
      VALUES (@title, @cat, @value_eur, @icon, @deadline, @sponsor, @description, @url, @is_real, @is_favorite, @draw_date, 'admin')
    `).run({ title, cat, deadline, sponsor, ...normaliseContest(req.body) });

    res.status(201).json({ id: info.lastInsertRowid });
  });

  // POST /api/admin/contests/instagram — quick add for a verified Instagram giveaway
  router.post('/contests/instagram', (req, res) => {
    const result = validateInstagramContest(req.body);
    if (result.error) return res.status(400).json({ error: result.error });
    const v = result.value;

    const info = db.prepare(`
      INSERT INTO contests (title, cat, value_eur, icon, deadline, sponsor, description, url,
                            is_real, is_favorite, platform, ig_account, steps, source)
      VALUES (@title, @cat, @value_eur, '📸', @deadline, @sponsor, '', @url,
              1, 0, 'instagram', @ig_account, @steps, 'admin')
    `).run({ ...v, sponsor: '@' + v.ig_account, steps: JSON.stringify(v.steps) });

    res.status(201).json({ id: info.lastInsertRowid });
  });

  // PATCH /api/admin/contests/:id/favorite — toggle favorite (max 3)
  router.patch('/contests/:id/favorite', (req, res) => {
    const id = parseId(req.params);
    if (id === null) return res.status(400).json({ error: 'Invalid id' });

    const { is_favorite } = req.body;

    // Instagram giveaways have their own section and never show as favorites
    if (is_favorite && platformOf(id) === 'instagram') {
      return res.status(400).json({ error: 'Instagram-Gewinnspiele können keine Favoriten sein.' });
    }

    if (is_favorite && activeFavCount() >= 3) {
      return res.status(400).json({ error: 'Maximal 3 Favoriten erlaubt.' });
    }

    const info = db.prepare('UPDATE contests SET is_favorite = ? WHERE id = ?').run(is_favorite ? 1 : 0, id);
    if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
    res.json({ id, is_favorite: is_favorite ? 1 : 0 });
  });

  // PUT /api/admin/contests/:id — full update
  router.put('/contests/:id', (req, res) => {
    const id = parseId(req.params);
    if (id === null) return res.status(400).json({ error: 'Invalid id' });

    const { title, cat, deadline, sponsor, active } = req.body;

    const urlError = invalidUrl(req.body);
    if (urlError) return res.status(400).json({ error: urlError });
    if (platformOf(id) === 'instagram' && !isInstagramPostUrl(req.body.url)) {
      return res.status(400).json({ error: 'Bitte den Link zu einem Instagram-Beitrag oder Reel angeben.' });
    }

    const info = db.prepare(`
      UPDATE contests
      SET title=@title, cat=@cat, value_eur=@value_eur, icon=@icon,
          deadline=@deadline, sponsor=@sponsor, description=@description,
          url=@url, is_real=@is_real, active=@active, draw_date=@draw_date,
          source='admin'
      WHERE id=@id
    `).run({
      id, title, cat, deadline, sponsor,
      ...normaliseContest(req.body),
      active: active !== undefined ? (active ? 1 : 0) : 1,
    });

    if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
    res.json({ updated: id });
  });

  // DELETE /api/admin/contests/:id — soft-delete
  router.delete('/contests/:id', (req, res) => {
    const id = parseId(req.params);
    if (id === null) return res.status(400).json({ error: 'Invalid id' });

    // source='admin' keeps the queue sync from re-activating this row
    const info = db.prepare("UPDATE contests SET active = 0, source = 'admin' WHERE id = ?").run(id);
    if (info.changes === 0) return res.status(404).json({ error: 'Not found' });
    res.json({ deactivated: id });
  });

  // GET /api/admin/agent-reports — list all dated report files, newest first
  router.get('/agent-reports', (_req, res) => {
    try {
      if (!fs.existsSync(REPORTS_DIR)) return res.json([]);
      const files = fs.readdirSync(REPORTS_DIR)
        .filter(f => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))
        .sort()
        .reverse();
      res.json(files.map(f => ({ date: f.replace('.md', '') })));
    } catch {
      res.json([]);
    }
  });

  // GET /api/admin/agent-reports/:date — return raw markdown for one report
  router.get('/agent-reports/:date', (req, res) => {
    const date = req.params.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'Invalid date' });
    const filepath = path.join(REPORTS_DIR, date + '.md');
    if (!fs.existsSync(filepath)) return res.status(404).json({ error: 'Not found' });
    res.set('Content-Type', 'text/plain; charset=utf-8').send(fs.readFileSync(filepath, 'utf8'));
  });

  return router;
};
