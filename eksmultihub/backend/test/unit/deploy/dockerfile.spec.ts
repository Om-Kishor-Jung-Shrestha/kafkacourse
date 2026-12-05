import * as fs from 'fs';
import * as path from 'path';

const file = (name: string) => fs.readFileSync(path.resolve(__dirname, '../../../', name), 'utf8');

/** Splits a Dockerfile into stages and returns the instruction lines (comments / blanks removed, line continuations joined). */
function stages(text: string) {
  const lines = text.replace(/\\\r?\n/g, ' ').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const out: { name: string; lines: string[] }[] = [];
  for (const l of lines) {
    const from = /^FROM\s+\S+(?:\s+AS\s+(\S+))?/i.exec(l);
    if (from) out.push({ name: from[1] ?? `stage${out.length}`, lines: [l] });
    else out[out.length - 1]?.lines.push(l);
  }
  return out;
}

describe('backend/Dockerfile (production image)', () => {
  const text = file('Dockerfile');
  const all = stages(text);
  const final = all[all.length - 1];

  it('the FINAL (shipped) stage creates and switches to a dedicated non-root user', () => {
    expect(final.name).toBe('runtime');
    expect(final.lines.some((l) => /groupadd\b.*\bapp\b/.test(l) && /useradd\b/.test(l))).toBe(true);
    const users = final.lines.filter((l) => /^USER\s/i.test(l));
    expect(users.length).toBeGreaterThan(0);
    const last = users[users.length - 1].split(/\s+/)[1];
    expect(last).not.toMatch(/^(root|0)(:|$)/);
    expect(last).toMatch(/^app/);
  });

  it('the user switch comes BEFORE the process starts (CMD / ENTRYPOINT) and after the files are copied with ownership', () => {
    const idx = (re: RegExp) => final.lines.findIndex((l) => re.test(l));
    expect(idx(/^USER\s/i)).toBeGreaterThan(idx(/^COPY\s/i));
    expect(idx(/^USER\s/i)).toBeLessThan(idx(/^CMD\s/i));
    expect(idx(/^USER\s/i)).toBeLessThan(idx(/^ENTRYPOINT\s/i));
    for (const copy of final.lines.filter((l) => /^COPY\s/i.test(l))) expect(copy).toContain('--chown=app:app');
  });

  it('writable runtime paths (uploads) belong to the app user', () => {
    expect(final.lines.join('\n')).toMatch(/chown -R app:app[^\n]*\/opt\/application/);
  });

  it('the runtime stage runs the compiled app, in production mode, without dev tooling', () => {
    expect(final.lines.join('\n')).toMatch(/NODE_ENV=production/);
    expect(final.lines.find((l) => /^CMD\s/i.test(l))).toContain('dist/main');
    expect(final.lines.join('\n')).not.toMatch(/npm (run )?start:dev|nest start|ts-node/);
  });

  it('never bakes secrets into the image: no secret build args / ENV, no .env or key files copied', () => {
    expect(text).not.toMatch(/^\s*(ARG|ENV)\s+\w*(SECRET|PASSWORD|TOKEN|ACCESS_KEY|PRIVATE_KEY|API_KEY)\w*/im);
    expect(text).not.toMatch(/COPY[^\n]*\.env/i);
    expect(text).not.toMatch(/aws[- ]?cli|awscli/i); // the deploy host fetches secrets; the app image does not need the AWS CLI
  });

  it('has a healthcheck and a signal-forwarding init', () => {
    expect(final.lines.some((l) => /^HEALTHCHECK\s/i.test(l))).toBe(true);
    expect(final.lines.join('\n')).toContain('tini');
  });

  it('the Docker build context ignores env files, keys and tests', () => {
    const ignore = file('Dockerfile.dockerignore');
    for (const needle of ['.env', '*.env', '*.pem', '*.key', 'node_modules', 'test']) expect(ignore.split('\n')).toContain(needle);
  });
});

describe('backend/Dockerfile.dev (development image) stays non-root too', () => {
  it('switches to the node user', () => {
    expect(file('Dockerfile.dev')).toMatch(/^USER node$/m);
  });
});
