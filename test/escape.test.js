'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { esc, safeUrl } = require('../public/js/escape.js');

describe('esc', () => {
  test('neutralises html tags', () => {
    assert.equal(esc('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  });

  test('escapes quotes and ampersands', () => {
    assert.equal(esc('a"b\'c&d'), 'a&quot;b&#39;c&amp;d');
  });

  test('handles null and numbers', () => {
    assert.equal(esc(null), '');
    assert.equal(esc(undefined), '');
    assert.equal(esc(500), '500');
  });
});

describe('safeUrl', () => {
  test('blocks javascript: in any case', () => {
    assert.equal(safeUrl('javascript:alert(1)'), '#');
    assert.equal(safeUrl('JaVaScRiPt:alert(1)'), '#');
  });

  test('keeps https and escapes it for attributes', () => {
    assert.equal(safeUrl('https://a.de/?x=1&y="2"'), 'https://a.de/?x=1&amp;y=&quot;2&quot;');
  });

  test('returns # for missing or non-http values', () => {
    assert.equal(safeUrl(undefined), '#');
    assert.equal(safeUrl('#'), '#');
    assert.equal(safeUrl('data:text/html,x'), '#');
  });
});
