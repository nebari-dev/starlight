import { beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { $ } from 'bun';

// Builds can take up to 3 minutes; override the 5 s default.
setDefaultTimeout(180_000);

const HOME = join(import.meta.dir, '../dist/index.html');

beforeAll(async () => {
  await $`bun run --filter '@nebari/starlight' build`.cwd(
    join(import.meta.dir, '../..'),
  );
  await $`bun run build:base`.cwd(join(import.meta.dir, '..'));
});

test('assets and links are prefixed with the base path', () => {
  const html = readFileSync(HOME, 'utf8');
  // CSS/font/asset URLs and internal nav links include the base.
  expect(html).toMatch(/(href|src)="\/demo-pack\//);
  // No bare-root asset references that would 404 behind the Worker subpath.
  expect(html).not.toMatch(/href="\/_astro\//);
});

test('nav tab and footer hrefs carry the base exactly once', () => {
  const html = readFileSync(HOME, 'utf8');
  const tabs = html.match(
    /<nav class="nbr-nav-tabs[^"]*"[^>]*>[\s\S]*?<\/nav>/,
  );
  expect(tabs, 'no nav tabs rendered').not.toBeNull();
  expect(tabs?.[0]).toMatch(/href="\/demo-pack\/guides\//);
  expect(html).not.toMatch(/\/demo-pack\/demo-pack\//);
});

test('the copy button points at an emitted Markdown file under the base', () => {
  const dist = join(import.meta.dir, '../dist');
  const html = readFileSync(
    join(dist, 'guides/deployment/build/index.html'),
    'utf8',
  );
  const source = html.match(/data-source="([^"]+)"/)?.[1];
  expect(source).toBe('/demo-pack/guides/deployment/build.md');
  expect(readFileSync(join(dist, 'guides/deployment/build.md'), 'utf8')).toBe(
    readFileSync(
      join(import.meta.dir, '../src/content/docs/guides/deployment/build.mdx'),
      'utf8',
    ),
  );
});
