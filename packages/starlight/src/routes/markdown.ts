/*
 * Serves every docs page's source file, as authored, at `<page-path>.md`. The
 * CopyPage button fetches these. A route rather than a build hook, so it also
 * works in `astro dev`.
 */

import { getCollection } from 'astro:content';
import { readFile } from 'node:fs/promises';
import { projectRoot } from 'virtual:nebari/config';
import type { APIRoute } from 'astro';
import { markdownPath } from '../utils/markdown-source';

export const prerender = true;

export async function getStaticPaths() {
  // Same draft rule as Starlight's own routes, so drafts never ship.
  const entries = await getCollection(
    'docs',
    ({ data }) => import.meta.env.MODE !== 'production' || !data.draft,
  );
  return entries
    .filter((entry) => entry.filePath)
    .map((entry) => ({
      params: { path: markdownPath(entry.id).replace(/\.md$/, '') },
      props: { filePath: entry.filePath },
    }));
}

export const GET: APIRoute = async ({ props }) =>
  new Response(await readFile(new URL(props.filePath, projectRoot), 'utf8'), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
