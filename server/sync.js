'use strict';

const { isInstagramUrl } = require('./instagram');

// Domains blocked because they aggregate third-party contests rather than
// linking directly to the contest organiser's own website.
const BLOCKED_URL_PREFIXES = [
  'https://www.einfach-sparsam.de',
];

// Deadlines are compared as strings, so only YYYY-MM-DD sorts correctly.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isHttpUrl(url) {
  if (typeof url !== 'string' || !url) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Synchronise the contests table with the agent's queue.
 * The queue is the source of truth for rows with source = 'queue':
 * new titles are inserted, known titles updated, missing titles deactivated.
 * Rows with source = 'admin' are never touched.
 *
 * @param {import('better-sqlite3').Database} db
 * @param {Array<object>} queue
 * @param {{ today: string }} opts  today as 'YYYY-MM-DD'
 * @returns {{ added: number, updated: number, deactivated: number, skipped: number }}
 */
function syncQueue(db, queue, { today }) {
  const stats = { added: 0, updated: 0, deactivated: 0, skipped: 0 };

  const findByTitle = db.prepare('SELECT id, url, source FROM contests WHERE title = ?');
  const insert = db.prepare(`
    INSERT INTO contests (title, cat, value_eur, icon, deadline, sponsor, description, url,
                          is_real, is_favorite, draw_date, source, active)
    VALUES (@title, @cat, @value_eur, @icon, @deadline, @sponsor, @description, @url,
            @is_real, @is_favorite, @draw_date, 'queue', @active)
  `);
  const update = db.prepare(`
    UPDATE contests
    SET cat = @cat, value_eur = @value_eur, icon = @icon, deadline = @deadline,
        sponsor = @sponsor, description = @description, url = @url, is_real = @is_real,
        draw_date = @draw_date,
        check_status = CASE WHEN @url_changed = 1 THEN NULL ELSE check_status END
    WHERE id = @id
  `);
  const refreshActive = db.prepare(`
    UPDATE contests
    SET active = CASE WHEN deadline >= @today
                       AND (check_status IS NULL OR check_status NOT LIKE 'dead:%')
                      THEN 1 ELSE 0 END
    WHERE id = @id
  `);
  const activeQueueRows = db.prepare(
    "SELECT id, title FROM contests WHERE source = 'queue' AND active = 1"
  );
  const deactivate = db.prepare('UPDATE contests SET active = 0 WHERE id = ?');

  db.transaction(() => {
    const seen = new Set();

    for (const item of queue) {
      if (!item || !item.title || !item.cat || !ISO_DATE.test(item.deadline || '')) { stats.skipped++; continue; }
      if (seen.has(item.title)) continue;
      // Instagram giveaways are curated by the admin only, never via the queue
      if (item.url && (!isHttpUrl(item.url) || isInstagramUrl(item.url) ||
                       BLOCKED_URL_PREFIXES.some(p => item.url.startsWith(p)))) {
        stats.skipped++;
        continue;
      }
      seen.add(item.title);

      const fields = {
        cat:         item.cat,
        value_eur:   item.value_eur ?? null,
        icon:        item.icon || '🎁',
        deadline:    item.deadline,
        sponsor:     item.sponsor || '',
        description: item.description || '',
        url:         item.url || '#',
        is_real:     item.is_real ? 1 : 0,
        draw_date:   item.draw_date ?? null,
      };

      const existing = findByTitle.get(item.title);
      if (!existing) {
        insert.run({
          title: item.title, ...fields,
          is_favorite: item.is_favorite ? 1 : 0,
          active: fields.deadline >= today ? 1 : 0,
        });
        stats.added++;
      } else if (existing.source === 'queue') {
        update.run({ id: existing.id, ...fields, url_changed: existing.url !== fields.url ? 1 : 0 });
        refreshActive.run({ id: existing.id, today });
        stats.updated++;
      }
    }

    for (const r of activeQueueRows.all()) {
      if (!seen.has(r.title)) {
        deactivate.run(r.id);
        stats.deactivated++;
      }
    }
  })();

  return stats;
}

module.exports = { syncQueue, isHttpUrl, BLOCKED_URL_PREFIXES };
