'use strict';

// Shared helpers for building HTML strings safely (index.html + admin.html).
// Every dynamic value inserted via innerHTML goes through esc(),
// every link target through safeUrl().

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/[&<>"']/g, ch => ESC_MAP[ch]);
}

function safeUrl(url) {
  if (typeof url !== 'string' || !url) return '#';
  try {
    const { protocol } = new URL(url);
    if (protocol === 'http:' || protocol === 'https:') return esc(url);
  } catch { /* not an absolute URL */ }
  return '#';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { esc, safeUrl };
}
