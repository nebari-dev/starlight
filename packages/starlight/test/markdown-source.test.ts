// packages/starlight/test/markdown-source.test.ts
import { expect, test } from 'bun:test';
import { markdownPath, markdownUrl } from '../src/utils/markdown-source.ts';

test('a page id maps to a sibling .md path', () => {
  expect(markdownPath('guides/deployment/build')).toBe(
    'guides/deployment/build.md',
  );
});

test('the root page maps to index.md for both ids Starlight uses', () => {
  expect(markdownPath('')).toBe('index.md');
  expect(markdownPath('index')).toBe('index.md');
});

test('urls carry the base once, with or without a trailing slash', () => {
  expect(markdownUrl('guides', '/')).toBe('/guides.md');
  expect(markdownUrl('guides', '/demo-pack')).toBe('/demo-pack/guides.md');
  expect(markdownUrl('guides', '/demo-pack/')).toBe('/demo-pack/guides.md');
});
