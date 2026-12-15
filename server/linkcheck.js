'use strict';

const { isHttpUrl } = require('./sync');

const DAY_MS = 24 * 60 * 60 * 1000;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

// Paths that mean "this is just the start page": /, /de, /de-de/, /de_DE, /home
const HOMEPAGE_PATH = /^\/(home\/?|[a-z]{2}([-_][a-z]{2})?\/?)?$/i;

const bareHost = h => h.toLowerCase().replace(/^www\./, '');

// A redirect only counts as "sent to the start page" when the contest URL itself was a
// specific page and the target is a bare start page (no query string). Campaigns that
// live at a domain root (e.g. adventskalender.example.com → /de/) are not affected.
function isHomepageRedirect(url, location) {
  if (!location) return false;
  try {
    const from = new URL(url);
    const to   = new URL(location, url);
    if (HOMEPAGE_PATH.test(from.pathname)) return false;
    if (to.search) return false;
    return bareHost(from.hostname) === bareHost(to.hostname) && HOMEPAGE_PATH.test(to.pathname);
  } catch {
    return false;
  }
}

/**
 * Map one HTTP outcome to a check_status value and whether the entry goes offline.
 * Only clear evidence (404/410, redirect to the start page) deactivates;
 * bot protection, server errors and network failures are merely recorded.
 */
function classifyResponse({ url, status, location, error }) {
  let checkStatus;
  if (error) {
    checkStatus = error === 'timeout' ? 'unknown:timeout' : 'unknown:error';
  } else if (status >= 200 && status < 300) {
    checkStatus = `ok:${status}`;
  } else if (status === 404 || status === 410) {
    checkStatus = `dead:${status}`;
  } else if (status >= 300 && status < 400) {
    checkStatus = isHomepageRedirect(url, location) ? 'dead:homepage-redirect' : `redirect:${status}`;
  } else {
    checkStatus = `unknown:${status}`;
  }
  return { checkStatus, deactivate: checkStatus.startsWith('dead:') };
}

async function probe(url, fetchImpl, timeoutMs) {
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'de-DE' },
    });
    res.body?.cancel?.().catch(() => {});
    return { url, status: res.status, location: res.headers.get('location'), error: null };
  } catch (e) {
    const timedOut = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return { url, status: null, location: null, error: timedOut ? 'timeout' : 'error' };
  }
}

/**
 * Check every active real contest link once and store the result.
 * Two strikes: the first dead result only marks the entry 'suspect:…'; it goes
 * offline when the next run (24 h later) is dead again. Any non-dead result
 * clears the mark. This absorbs transient 404s and one-off geo/bot redirects.
 * @returns {Promise<{ checked: number, ok: number, suspect: number, dead: number, unknown: number }>}
 */
async function runLinkCheck(db, { fetchImpl = fetch, concurrency = 5, timeoutMs = 10000 } = {}) {
  // Instagram answers unreliably without login, so only web pages are probed
  const rows = db.prepare("SELECT id, url, check_status FROM contests WHERE active = 1 AND is_real = 1 AND platform = 'web'").all()
    .filter(r => isHttpUrl(r.url));
  const save = db.prepare(`
    UPDATE contests
    SET check_status = @checkStatus,
        active = CASE WHEN @deactivate = 1 THEN 0 ELSE active END
    WHERE id = @id
  `);
  const stats = { checked: 0, ok: 0, suspect: 0, dead: 0, unknown: 0 };

  let next = 0;
  async function worker() {
    while (next < rows.length) {
      const r = rows[next++];
      let { checkStatus, deactivate } = classifyResponse(await probe(r.url, fetchImpl, timeoutMs));
      const firstStrike = deactivate && !String(r.check_status || '').startsWith('suspect:');
      if (firstStrike) {
        checkStatus = checkStatus.replace(/^dead:/, 'suspect:');
        deactivate = false;
      }
      save.run({ id: r.id, checkStatus, deactivate: deactivate ? 1 : 0 });
      stats.checked++;
      if (deactivate) stats.dead++;
      else if (firstStrike) stats.suspect++;
      else if (checkStatus.startsWith('ok:') || checkStatus.startsWith('redirect:')) stats.ok++;
      else stats.unknown++;
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, rows.length) }, worker));

  console.log(`Link-Check: ${stats.checked} geprüft, ${stats.ok} ok, ${stats.suspect} verdächtig, ${stats.dead} tot, ${stats.unknown} unklar`);
  return stats;
}

/** First run 60 s after start, then every 24 h. Disabled with LINK_CHECK=off. */
function scheduleLinkCheck(db) {
  if (process.env.LINK_CHECK === 'off') return;
  const run = () => runLinkCheck(db).catch(e => console.error('Link-Check error:', e.message));
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, DAY_MS).unref();
}

module.exports = { classifyResponse, runLinkCheck, scheduleLinkCheck };
