import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

describe('publik bug button', () => {
  it('has what the publik scan looks for', () => {
    const module = read('./publik-report.js');
    expect(module).toContain('APP_SLUG = "cocostudy"');
    expect(module).toContain('/api/report');
    expect(module).toContain('Report a Bug');
  });

  it('may reach publik from the publik site only', () => {
    const { headers } = JSON.parse(read('../../../vercel.json')) as {
      headers: { has?: unknown; missing?: unknown; headers: { key: string; value: string }[] }[];
    };
    const connect = (rule: (typeof headers)[number]) =>
      rule.headers.find(h => h.key === 'Content-Security-Policy')?.value.match(/connect-src[^;]*/)?.[0];
    expect(connect(headers.find(h => h.has)!)).toContain('https://publikhq.com');
    expect(connect(headers.find(h => h.missing)!)).not.toContain('publikhq.com');
  });
});
