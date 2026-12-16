import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ExpressiveCodeTheme,
  StarlightExpressiveCodeOptions,
} from '@astrojs/starlight/expressive-code';
import type { StarlightPlugin } from '@astrojs/starlight/types';
import type { AstroIntegration } from 'astro';
import { customizeTheme } from './code-theme';

/// <reference path="./virtual.d.ts" />

/**
 * Prepend the site's `base` to root-absolute `href`/`src` attributes in a chunk
 * of built HTML (e.g. `/reference/configuration/` → `/starlight/reference/...`).
 *
 * Astro only rewrites the links it generates itself (sidebar, pagination, and
 * bundled assets); links authored in content — Markdown links, `<LinkCard>`
 * hrefs, hero `actions` — are emitted verbatim and 404 under a base path. This
 * makes the documented "use root-relative links" convention hold for every pack
 * regardless of the Markdown processor. A no-op when the site has no base (local
 * dev/preview serve from `/`).
 */
export function withBasePrefix(html: string, base: string): string {
  // Astro normalizes base with a trailing slash ("/starlight/"); drop it so we
  // can concatenate cleanly. An empty result means "served from root" — skip.
  const prefix = base.replace(/\/+$/, '');
  if (!prefix) return html;
  return html.replace(
    /(\s(?:href|src)=)(["'])(\/[^"']*)\2/g,
    (match, attr: string, quote: string, url: string) => {
      // Leave protocol-relative URLs (//host) and already-prefixed links
      // (Astro-generated nav and `/starlight/_astro/...` bundles) untouched.
      if (
        url.startsWith('//') ||
        url === prefix ||
        url.startsWith(`${prefix}/`)
      ) {
        return match;
      }
      return `${attr}${quote}${prefix}${url}${quote}`;
    },
  );
}

export interface NebariThemeOptions {
  /**
   * URL the header logo links to. Defaults to the site's own base
   * (`import.meta.env.BASE_URL`). Set it to the portal root so the logo
   * returns users to `packs.nebari.dev/`.
   */
  logoHref?: string;
  /**
   * Top-level header tabs. When omitted, the header is byte-identical to
   * stock Starlight. Root-absolute hrefs (`/guides/`) get the site base
   * prefixed; absolute and protocol-relative ones (`https://packs.nebari.dev`)
   * are rendered verbatim and open in a new tab.
   */
  nav?: Array<{ label: string; href: string }>;
  /**
   * URL the header GitHub icon links to. Defaults to the Nebari org
   * (`https://github.com/nebari-dev`). Set it to the pack's own repository.
   */
  githubHref?: string;
  /**
   * Replace the bundled Nebari mark in the header. Each value is used as the
   * `<img src>` verbatim — point it at a file in the site's `public/` dir
   * (root-absolute paths get the site base prefixed at build time) or an
   * absolute URL. A variant that is omitted falls back to the other one, so a
   * single-image logo only needs `light`. `alt` defaults to "Nebari".
   */
  logo?: { light?: string; dark?: string; alt?: string };
  /**
   * Show a "Copy page" button beside each page title and publish every page's
   * Markdown source at `<page-path>.md`. Defaults to `true`. To replace only
   * the button, set `components.CopyPage` in the Starlight config.
   */
  copyPage?: boolean;
}

interface ResolvedOptions {
  logoHref: string | null;
  nav: Array<{ label: string; href: string }> | null;
  logo: { light: string; dark: string; alt: string } | null;
  copyPage: boolean;
}

/** Astro integration that exposes the theme config to components via virtual modules. */
function nebariConfigIntegration(
  resolved: ResolvedOptions,
  copyPageComponent: string,
): AstroIntegration {
  // Captured in config:setup, consumed in build:done to prefix content links.
  let base = '/';
  return {
    name: '@nebari/starlight/config',
    hooks: {
      'astro:config:setup'({ config, updateConfig, injectRoute }) {
        base = config.base;
        if (resolved.copyPage) {
          injectRoute({
            pattern: '/[...path].md',
            entrypoint: '@nebari/starlight/routes/markdown.ts',
            prerender: true,
          });
        }
        // Relative overrides resolve from the project root, as Starlight's do.
        const copyPagePath = copyPageComponent.startsWith('.')
          ? resolve(fileURLToPath(config.root), copyPageComponent)
          : copyPageComponent;
        const modules: Record<string, string> = {
          'virtual:nebari/config': Object.entries({
            ...resolved,
            projectRoot: config.root.href,
          })
            .map(
              ([key, value]) =>
                `export const ${key} = ${JSON.stringify(value)};`,
            )
            .join('\n'),
          'virtual:nebari/components/CopyPage': `export { default } from ${JSON.stringify(copyPagePath)};`,
        };
        updateConfig({
          vite: {
            plugins: [
              {
                name: '@nebari/starlight/virtual-config',
                resolveId(id: string) {
                  return id in modules ? `\0${id}` : undefined;
                },
                load(id: string) {
                  return id.startsWith('\0') ? modules[id.slice(1)] : undefined;
                },
              },
            ],
          },
        });
      },
      // Prefix root-absolute links authored in content with the site base.
      // Runs only at build time; dev/preview serve from `/` (a no-op prefix).
      'astro:build:done'({ dir }) {
        const outDir = fileURLToPath(dir);
        const rewrite = (target: string) => {
          for (const entry of readdirSync(target, { withFileTypes: true })) {
            const path = join(target, entry.name);
            if (entry.isDirectory()) {
              rewrite(path);
            } else if (entry.name.endsWith('.html')) {
              const html = readFileSync(path, 'utf8');
              const next = withBasePrefix(html, base);
              if (next !== html) writeFileSync(path, next);
            }
          }
        };
        rewrite(outDir);
      },
    },
  };
}

function nebariExpressiveCode(
  consumer: StarlightExpressiveCodeOptions,
): StarlightExpressiveCodeOptions {
  const { styleOverrides, ...rest } = consumer;
  const { frames, ...otherStyleOverrides } = styleOverrides ?? {};
  return {
    themes: ['github-dark', 'github-light'],
    ...rest,
    customizeTheme: (theme: ExpressiveCodeTheme) => {
      const themed = customizeTheme(theme);
      return consumer.customizeTheme ? consumer.customizeTheme(themed) : themed;
    },
    styleOverrides: {
      borderRadius: 'var(--nbr-radius-sm)',
      borderColor: 'var(--nbr-border)',
      codeLineHeight: '1.375rem',
      ...otherStyleOverrides,
      frames: {
        editorBackground: 'var(--nbr-background)',
        terminalBackground: 'var(--nbr-background)',
        editorActiveTabBackground: 'var(--nbr-background)',
        editorTabBarBackground: 'var(--nbr-muted)',
        terminalTitlebarBackground: 'var(--nbr-muted)',
        terminalTitlebarForeground: 'var(--nbr-foreground)',
        frameBoxShadowCssValue: 'none',
        editorActiveTabIndicatorTopColor: 'transparent',
        editorActiveTabIndicatorBottomColor: 'var(--nbr-primary)',
        editorActiveTabIndicatorHeight: '2px',
        editorActiveTabBorderColor: 'var(--nbr-border)',
        editorTabBarBorderColor: 'var(--nbr-border)',
        editorTabBarBorderBottomColor: 'var(--nbr-border)',
        terminalTitlebarBorderBottomColor: 'var(--nbr-border)',
        terminalTitlebarDotsForeground: 'var(--nbr-border)',
        terminalTitlebarDotsOpacity: '1',
        inlineButtonForeground: 'var(--nbr-foreground)',
        ...frames,
      },
    },
  };
}

export function nebari(options: NebariThemeOptions = {}): StarlightPlugin {
  const { light, dark, alt } = options.logo ?? {};
  const resolved: ResolvedOptions = {
    logoHref: options.logoHref ?? null,
    nav: options.nav ?? null,
    // Cross-fall back the variants so a single-image logo only needs one; no
    // images at all means "use the bundled Nebari mark" (SiteTitle's default).
    logo:
      light || dark
        ? {
            light: (light ?? dark) as string,
            dark: (dark ?? light) as string,
            alt: alt ?? 'Nebari',
          }
        : null,
    copyPage: options.copyPage ?? true,
  };
  return {
    name: '@nebari/starlight',
    hooks: {
      'i18n:setup'({ injectTranslations }) {
        injectTranslations({
          en: {
            'search.label': 'Search docs…',
            'nebari.navLabel': 'Site',
            'nebari.breadcrumbLabel': 'Breadcrumb',
            'nebari.updated': 'Updated',
            'nebari.readTime': '{{minutes}} min read',
            'nebari.guideTime': '{{minutes}} min',
            'nebari.copyPage': 'Copy page as Markdown',
            'nebari.copyPageCopied': 'Copied',
            'nebari.copyPageFailed': 'Copy failed',
          },
        });
      },
      'config:setup'({ config, updateConfig, addIntegration }) {
        updateConfig({
          customCss: [
            '@nebari/starlight/fonts/font-face.css',
            '@nebari/starlight/styles/nebari-tokens.css',
            '@nebari/starlight/styles/theme.css',
            '@nebari/starlight/styles/chrome.css',
            '@nebari/starlight/styles/components.css',
            ...(config.customCss ?? []),
          ],
          components: {
            SiteTitle: '@nebari/starlight/components/SiteTitle.astro',
            Search: '@nebari/starlight/components/Search.astro',
            Head: '@nebari/starlight/components/Head.astro',
            Footer: '@nebari/starlight/components/Footer.astro',
            Sidebar: '@nebari/starlight/components/Sidebar.astro',
            ThemeSelect: '@nebari/starlight/components/ThemeSelect.astro',
            PageTitle: '@nebari/starlight/components/PageTitle.astro',
            LastUpdated: '@nebari/starlight/components/LastUpdated.astro',
            MarkdownContent:
              '@nebari/starlight/components/MarkdownContent.astro',
            ...(config.components ?? {}),
          },
          lastUpdated: config.lastUpdated ?? true,
          social: [
            {
              icon: 'github',
              label: 'GitHub',
              href: options.githubHref ?? 'https://github.com/nebari-dev',
            },
            ...(config.social ?? []),
          ],
          expressiveCode:
            config.expressiveCode === false
              ? false
              : nebariExpressiveCode(
                  config.expressiveCode === true || !config.expressiveCode
                    ? {}
                    : config.expressiveCode,
                ),
        });
        // Not a Starlight component, so Starlight's schema drops it from the
        // parsed config. Plugins see the raw config, where it is still present.
        const { CopyPage } = (config.components ?? {}) as Record<
          string,
          string | undefined
        >;
        addIntegration(
          nebariConfigIntegration(
            resolved,
            CopyPage ?? '@nebari/starlight/components/CopyPage.astro',
          ),
        );
      },
    },
  };
}
