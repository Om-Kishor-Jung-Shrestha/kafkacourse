#!/usr/bin/env node
/* Friendly guard run by `pre*` npm scripts. Replaces the cryptic `sh: 1: jest: not found` with an actionable message. */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const bin = (n) => fs.existsSync(path.join(root, 'node_modules', '.bin', n));
const missing = ['jest', 'tsc', 'eslint', 'prettier'].filter((n) => !bin(n));

if (!fs.existsSync(path.join(root, 'node_modules')) || missing.length) {
  const hasLock = fs.existsSync(path.join(root, 'package-lock.json'));
  console.error(
    [
      '',
      '✖ Dependencies are not installed in backend/ (' + (missing.length ? 'missing: ' + missing.join(', ') : 'no node_modules') + ').',
      '  The Docker stack installs them INSIDE the container; running npm scripts on your host needs them locally too:',
      '',
      hasLock ? '    npm ci' : '    npm install      # first time only: also creates package-lock.json — commit it, then use `npm ci`',
      '    npx prisma generate',
      '',
    ].join('\n'),
  );
  process.exit(1);
}
if (!fs.existsSync(path.join(root, 'node_modules', '.prisma', 'client', 'index.js'))) {
  console.warn('⚠ Prisma client is not generated yet — run `npx prisma generate` (needed by the integration suite and by `npm run typecheck`).');
}
