'use strict';

// Instagram contests are entered by the admin only (spec: approach A).
// Rules: verified brand account, a post or reel link, quick steps only.

const IG_STEPS = ['follow', 'like', 'comment', 'tag1'];

// /p/<id>, /reel/<id>, /tv/<id>, optionally prefixed by the account: /<account>/p/<id>
const POST_URL = /^https:\/\/(www\.)?instagram\.com\/([A-Za-z0-9._]{1,30}\/)?(p|reel|tv)\/[A-Za-z0-9_-]+\/?(\?[^#]*)?$/;
const HANDLE   = /^[A-Za-z0-9._]{1,30}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isInstagramPostUrl(url) {
  return typeof url === 'string' && POST_URL.test(url);
}

function isInstagramUrl(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'instagram.com' || host.endsWith('.instagram.com');
  } catch {
    return false;
  }
}

function normaliseAccount(raw) {
  if (typeof raw !== 'string') return null;
  const handle = raw.trim().replace(/^@/, '');
  return HANDLE.test(handle) ? handle : null;
}

/**
 * @returns {{ error: string } | { value: { title, cat, deadline, value_eur, url, ig_account, steps } }}
 */
function validateInstagramContest(body = {}) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || !body.cat || !ISO_DATE.test(body.deadline || '')) {
    return { error: 'Titel, Kategorie und Teilnahmeschluss (JJJJ-MM-TT) sind Pflicht.' };
  }
  if (!isInstagramPostUrl(body.url)) {
    return { error: 'Bitte den Link zu einem Instagram-Beitrag oder Reel angeben.' };
  }
  const account = normaliseAccount(body.account);
  if (!account) return { error: 'Ungültiger Instagram-Account.' };

  const given = Array.isArray(body.steps) ? body.steps : [];
  const steps = IG_STEPS.filter(s => given.includes(s));
  if (steps.length === 0) return { error: 'Mindestens einen Teilnahme-Schritt auswählen.' };

  if (body.verified !== true) {
    return { error: 'Bitte bestätigen, dass der Account verifiziert ist.' };
  }

  const value = Number(body.value_eur);
  return {
    value: {
      title, cat: body.cat, deadline: body.deadline, url: body.url,
      value_eur: body.value_eur != null && body.value_eur !== '' && Number.isFinite(value) ? value : null,
      ig_account: account, steps,
    },
  };
}

/** Parse the stored steps column; anything unreadable becomes []. */
function parseSteps(raw) {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter(s => IG_STEPS.includes(s)) : [];
  } catch {
    return [];
  }
}

module.exports = {
  IG_STEPS, isInstagramPostUrl, isInstagramUrl, normaliseAccount, validateInstagramContest, parseSteps,
};
