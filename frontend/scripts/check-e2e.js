#!/usr/bin/env node
/* Guard for `npm run test:e2e`: replaces `sh: 1: playwright: not found` with the exact setup steps. */
const fs = require('fs');
const path = require('path');

const e2e = path.resolve(__dirname, '..', 'tests', 'e2e');
if (!fs.existsSync(path.join(e2e, 'node_modules', '.bin', 'playwright'))) {
  console.error(
    [
      '',
      '✖ Playwright is not installed (tests/e2e has its own package.json, separate from the frontend deps).',
      '  One-time setup:',
      '',
      '    npm run install:browsers      # npm install in tests/e2e + download Chromium (+ OS libraries)',
      '',
      '  The app stack must also be running (the specs drive a real browser against http://localhost):',
      '',
      '    docker compose up -d --wait   # from the repo root',
      '',
    ].join('\n'),
  );
  process.exit(1);
}
