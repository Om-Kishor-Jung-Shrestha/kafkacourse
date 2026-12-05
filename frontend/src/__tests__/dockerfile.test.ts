import * as fs from 'fs';
import * as path from 'path';

/** frontend/ is the Docker build context, so the Dockerfile sits two levels above src/__tests__. */
const read = (name: string) => fs.readFileSync(path.resolve(__dirname, '../..', name), 'utf8');

describe('frontend/Dockerfile (production image)', () => {
  const text = read('Dockerfile');
  const instructions = text.replace(/\\\r?\n/g, ' ').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const finalFrom = instructions.map((l, i) => (/^FROM\s/i.test(l) ? i : -1)).filter((i) => i >= 0).pop() as number;
  const final = instructions.slice(finalFrom);

  it('the final stage creates a dedicated non-root user and switches to it before starting the server', () => {
    expect(final.some((l) => /groupadd\b.*\bapp\b/.test(l) && /useradd\b/.test(l))).toBe(true);
    const userIdx = final.findIndex((l) => /^USER\s/i.test(l));
    expect(userIdx).toBeGreaterThan(-1);
    expect(final[userIdx]).not.toMatch(/^USER\s+(root|0)(:|$)/i);
    expect(userIdx).toBeLessThan(final.findIndex((l) => /^CMD\s/i.test(l)));
  });

  it('copies the build output owned by the app user and listens on an unprivileged port', () => {
    for (const copy of final.filter((l) => /^COPY\s/i.test(l))) expect(copy).toContain('--chown=app:app');
    expect(final.join('\n')).toMatch(/PORT=3000/);
    expect(final.join('\n')).not.toMatch(/EXPOSE\s+(80|443)\b/);
  });

  it('does not accept or embed secrets (only the public NEXT_PUBLIC_* build arg)', () => {
    expect(text).not.toMatch(/^\s*(ARG|ENV)\s+\w*(SECRET|PASSWORD|TOKEN|ACCESS_KEY|PRIVATE_KEY)\w*/im);
    expect(text).not.toMatch(/COPY[^\n]*\.env/i);
    expect(text).toMatch(/ARG NEXT_PUBLIC_API_URL/);
  });

  it('the build context ignores env files and tests', () => {
    const ignore = read('Dockerfile.dockerignore').split('\n');
    for (const needle of ['.env', '*.env', 'node_modules', 'tests']) expect(ignore).toContain(needle);
  });
});

describe('next.config standalone output', () => {
  it('is switched on only by the production image (NEXT_OUTPUT=standalone), leaving dev untouched', () => {
    const cfg = read('next.config.ts');
    expect(cfg).toContain("process.env.NEXT_OUTPUT === 'standalone'");
    expect(read('Dockerfile')).toContain('NEXT_OUTPUT=standalone');
  });
});
