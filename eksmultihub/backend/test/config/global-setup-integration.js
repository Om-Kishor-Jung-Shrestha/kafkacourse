/* eslint-disable */
// Jest globalSetup for the integration suite (plain CommonJS so it needs no transform).
//  1. refuse to run against anything that is not a dedicated TEST database,
//  2. make sure Postgres is reachable, and create the schema in it (prisma db push).
const { execSync } = require('child_process');
const net = require('net');
const path = require('path');

const DEFAULT_URL = 'postgresql://postgres:postgres@127.0.0.1:5434/multihub_test';

function reachable(host, port, ms = 3000) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (ok) => { s.destroy(); resolve(ok); };
    s.setTimeout(ms, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

module.exports = async () => {
  const url = process.env.TEST_DATABASE_URL || DEFAULT_URL;
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!/test/i.test(dbName)) {
    throw new Error(`REFUSING TO RUN: TEST_DATABASE_URL points at database "${dbName}". Integration tests wipe tables; the database name must contain "test".`);
  }
  const host = parsed.hostname;
  const port = Number(parsed.port || 5432);
  if (!(await reachable(host, port))) {
    throw new Error(`BLOCKED: PostgreSQL is not reachable at ${host}:${port}. Start the isolated test infrastructure first: npm run test:infra:up`);
  }
  try {
    execSync('npx prisma db push --skip-generate --accept-data-loss', {
      cwd: path.resolve(__dirname, '../..'),
      env: { ...process.env, DATABASE_URL: url, DIRECT_DATABASE_URL: url },
      stdio: 'pipe',
    });
  } catch (e) {
    throw new Error(`Could not create the test schema with prisma db push:\n${e.stderr ? e.stderr.toString() : e.message}`);
  }
  process.env.TEST_DATABASE_URL = url;
};
