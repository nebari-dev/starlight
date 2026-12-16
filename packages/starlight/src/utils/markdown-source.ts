/** Path of a page's Markdown source within the site, without a leading slash. */
export function markdownPath(entryId: string): string {
  // Starlight normalizes the root page's `index` id to an empty string.
  return `${entryId || 'index'}.md`;
}

/**
 * URL of a page's Markdown source under the site `base`. Built here because
 * `withBasePrefix` only rewrites `href`/`src` attributes, at build time.
 */
export function markdownUrl(entryId: string, base: string): string {
  return `${base.replace(/\/+$/, '')}/${markdownPath(entryId)}`;
}
