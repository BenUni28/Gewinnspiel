'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

// better-sqlite3 >= 12.10 ships prebuilt binaries only for Node 22+.
// On node:20-alpine `npm ci` would fall back to node-gyp and fail (no toolchain).
test('Docker image uses Node 22+ (better-sqlite3 prebuilds)', () => {
  const docker = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
  const m = docker.match(/^FROM node:(\d+)/m);
  assert.ok(m, 'Dockerfile must start FROM node:<major>');
  assert.ok(Number(m[1]) >= 22, `Dockerfile uses node:${m[1]}`);
});

test('package.json engines require Node 22+', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.engines.node, '>=22');
});
