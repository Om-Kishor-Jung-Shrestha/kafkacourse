/**
 * Warm-up: the stack runs the Next.js DEV server, which compiles a route the FIRST time it is requested (several seconds each).
 * With parallel workers that first compile lands inside a test's 10 s assertion window, so a login redirect, "Create draft" or a
 * link click looked "stuck" on the old URL — a different test each run. Requesting every route once, up front, moves that cost
 * out of the tests. Dynamic segments use a placeholder id: the page SHELL is compiled whatever the id resolves to.
 * Failures here only warn: the tests themselves are the judge.
 */
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost';

const ROUTES = [
  '/', '/login', '/register', '/courses', '/courses/warmup', '/search?q=react', '/cart', '/wishlist', '/checkout', '/checkout/success', '/teach',
  '/dashboard', '/my-courses', '/notifications', '/profile', '/purchases', '/recommendations',
  '/admin', '/admin?tab=courses', '/superadmin',
  '/creator/dashboard', '/creator/coupons', '/creator/courses/new', '/creator/courses/warmup/manage',
  '/preview/warmup', '/learn/warmup', '/certificate/warmup', '/receipt/warmup', '/verify/warmup', '/auth/callback',
];

async function warm(path: string): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120_000);
  try {
    await fetch(BASE + path, { signal: ctrl.signal, redirect: 'follow' }).then((r) => r.arrayBuffer());
    return null;
  } catch (e) {
    return `${path}: ${(e as Error).message}`;
  } finally {
    clearTimeout(timer);
  }
}

export default async function globalSetup(): Promise<void> {
  const started = Date.now();
  const problems: string[] = [];
  const queue = [...ROUTES];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let path = queue.shift(); path; path = queue.shift()) {
        const problem = await warm(path);
        if (problem) problems.push(problem);
      }
    }),
  );
  console.log(`[e2e warm-up] ${ROUTES.length - problems.length}/${ROUTES.length} routes compiled in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  if (problems.length) console.warn(`[e2e warm-up] skipped:\n  ${problems.join('\n  ')}`);
}
