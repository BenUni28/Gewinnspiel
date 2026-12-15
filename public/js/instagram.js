'use strict';

// Helpers for the Instagram section on the homepage (also loaded by tests).

const IG_STEP_ORDER  = ['follow', 'like', 'comment', 'tag1'];
const IG_STEP_LABELS = {
  follow:  '➕ Folgen',
  like:    '❤ Liken',
  comment: '💬 Kommentieren',
  tag1:    '👤 1 Person markieren',
};

function stepLabels(steps) {
  if (!Array.isArray(steps)) return [];
  return IG_STEP_ORDER.filter(s => steps.includes(s)).map(s => IG_STEP_LABELS[s]);
}

// Instagram giveaways live in their own section — never in the main grid or favorites.
function splitByPlatform(list) {
  const web = [], instagram = [];
  for (const c of list || []) (c.platform === 'instagram' ? instagram : web).push(c);
  return { web, instagram };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { IG_STEP_LABELS, stepLabels, splitByPlatform };
}
