// packages/starlight/test/options.test.ts
import { expect, test } from 'bun:test';
import { nebari } from '../src/index.ts';

// Run the plugin's config:setup hook with a stub context and capture what it
// passes to updateConfig/addIntegration, so option handling is testable
// without a full Astro build.
// biome-ignore lint/suspicious/noExplicitAny: stubbed Starlight hook context
function runConfigSetup(plugin: ReturnType<typeof nebari>, config: any = {}) {
  // biome-ignore lint/suspicious/noExplicitAny: captured hook outputs
  let updated: any;
  // biome-ignore lint/suspicious/noExplicitAny: captured hook outputs
  let integration: any;
  // biome-ignore lint/suspicious/noExplicitAny: stubbed Starlight hook context
  (plugin.hooks['config:setup'] as any)({
    config,
    // biome-ignore lint/suspicious/noExplicitAny: captured hook outputs
    updateConfig(next: any) {
      updated = next;
    },
    // biome-ignore lint/suspicious/noExplicitAny: captured hook outputs
    addIntegration(i: any) {
      integration = i;
    },
  });
  return { updated, integration };
}

/** Run the integration's setup and expose its virtual modules and routes. */
// biome-ignore lint/suspicious/noExplicitAny: stubbed Astro hook context
function runIntegration(integration: any) {
  const routes: Array<{ pattern: string }> = [];
  // biome-ignore lint/suspicious/noExplicitAny: captured hook outputs
  let vitePlugin: any;
  integration.hooks['astro:config:setup']({
    config: { base: '/', root: new URL('file:///site/') },
    injectRoute(route: { pattern: string }) {
      routes.push(route);
    },
    // biome-ignore lint/suspicious/noExplicitAny: captured hook outputs
    updateConfig(next: any) {
      vitePlugin = next.vite.plugins[0];
    },
  });
  return {
    routes,
    load: (id: string): string => vitePlugin.load(`\0${id}`),
  };
}

/** Resolve the virtual:nebari/config module source the integration serves. */
// biome-ignore lint/suspicious/noExplicitAny: stubbed Astro hook context
function virtualConfigSource(integration: any): string {
  return runIntegration(integration).load('virtual:nebari/config');
}

test('GitHub social link defaults to the Nebari org', () => {
  const { updated } = runConfigSetup(nebari());
  expect(updated.social[0]).toEqual({
    icon: 'github',
    label: 'GitHub',
    href: 'https://github.com/nebari-dev',
  });
});

test('githubHref points the GitHub social link at the given repo', () => {
  const { updated } = runConfigSetup(
    nebari({ githubHref: 'https://github.com/nebari-dev/my-pack' }),
  );
  expect(updated.social[0].href).toBe('https://github.com/nebari-dev/my-pack');
  expect(updated.social).toHaveLength(1);
});

test('consumer social entries are kept after the GitHub link', () => {
  const { updated } = runConfigSetup(
    nebari({ githubHref: 'https://github.com/nebari-dev/my-pack' }),
    { social: [{ icon: 'discord', label: 'Discord', href: 'https://d' }] },
  );
  expect(updated.social).toHaveLength(2);
  expect(updated.social[1].icon).toBe('discord');
});

test('logo defaults to null (bundled Nebari mark)', () => {
  const { integration } = runConfigSetup(nebari());
  expect(virtualConfigSource(integration)).toContain(
    'export const logo = null;',
  );
});

test('logo variants cross-fall back and alt defaults to Nebari', () => {
  const { integration } = runConfigSetup(
    nebari({ logo: { light: '/logo.svg' } }),
  );
  const source = virtualConfigSource(integration);
  expect(source).toContain(
    'export const logo = {"light":"/logo.svg","dark":"/logo.svg","alt":"Nebari"};',
  );
});

test('logo passes through explicit variants and alt', () => {
  const { integration } = runConfigSetup(
    nebari({ logo: { light: '/l.svg', dark: '/d.svg', alt: 'My Pack' } }),
  );
  const source = virtualConfigSource(integration);
  expect(source).toContain(
    'export const logo = {"light":"/l.svg","dark":"/d.svg","alt":"My Pack"};',
  );
});

test('logoHref still reaches the virtual module', () => {
  const { integration } = runConfigSetup(
    nebari({ logoHref: 'https://packs.nebari.dev/' }),
  );
  expect(virtualConfigSource(integration)).toContain(
    'export const logoHref = "https://packs.nebari.dev/";',
  );
});

test('copyPage is on by default and publishes the Markdown route', () => {
  const { integration } = runConfigSetup(nebari());
  const { routes, load } = runIntegration(integration);
  expect(routes.map((route) => route.pattern)).toEqual(['/[...path].md']);
  expect(load('virtual:nebari/config')).toContain(
    'export const copyPage = true;',
  );
  expect(load('virtual:nebari/components/CopyPage')).toContain(
    '"@nebari/starlight/components/CopyPage.astro"',
  );
});

test('copyPage: false drops the button and the Markdown route', () => {
  const { integration } = runConfigSetup(nebari({ copyPage: false }));
  const { routes, load } = runIntegration(integration);
  expect(routes).toEqual([]);
  expect(load('virtual:nebari/config')).toContain(
    'export const copyPage = false;',
  );
});

test('components.CopyPage replaces the button, relative to the project root', () => {
  const { integration } = runConfigSetup(nebari(), {
    components: { CopyPage: './src/MyCopy.astro' },
  });
  expect(
    runIntegration(integration).load('virtual:nebari/components/CopyPage'),
  ).toBe('export { default } from "/site/src/MyCopy.astro";');
});
