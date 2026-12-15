'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { stepLabels, splitByPlatform } = require('../public/js/instagram.js');

test('stepLabels keeps known steps in canonical order', () => {
  assert.deepEqual(stepLabels(['comment', 'like', 'share']), ['❤ Liken', '💬 Kommentieren']);
  assert.deepEqual(stepLabels(['tag1', 'follow']), ['➕ Folgen', '👤 1 Person markieren']);
});

test('stepLabels tolerates junk', () => {
  assert.deepEqual(stepLabels(null), []);
  assert.deepEqual(stepLabels('like'), []);
});

test('splitByPlatform keeps instagram out of the web list, even as favorite', () => {
  const { web, instagram } = splitByPlatform([
    { id: 1 }, { id: 2, platform: 'instagram', is_favorite: 1 }, { id: 3, platform: 'web' },
  ]);
  assert.deepEqual(web.map(c => c.id), [1, 3]);
  assert.deepEqual(instagram.map(c => c.id), [2]);
});
