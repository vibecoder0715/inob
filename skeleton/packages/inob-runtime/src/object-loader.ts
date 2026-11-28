// Object loader by tag (Requirement 73): reads objects-index.json written by `npm run scan`.
export interface IndexEntry { id: string; folder: string; name: string; tags: string[]; model_type: string }

/** Folder URLs of every object whose tags include all `tags`, in index order, up to `limit` (default 8). */
export async function findObjectsByTag(
  indexUrl: string, tags: string[], opts: { limit?: number; fetch?: (u: string) => Promise<Response> } = {},
): Promise<{ entry: IndexEntry; folderUrl: string }[]> {
  const f = opts.fetch ?? ((u: string) => fetch(u));
  const res = await f(indexUrl);
  if (!res.ok) throw new Error(`cannot load ${indexUrl}: HTTP ${res.status}`);
  const entries = (await res.json()) as IndexEntry[];
  const base = new URL(".", new URL(indexUrl, globalThis.location?.href ?? "http://localhost/")).href;
  return entries
    .filter((e) => tags.every((t) => e.tags.includes(t)))
    .slice(0, opts.limit ?? 8)
    .map((entry) => ({ entry, folderUrl: new URL(`${entry.folder}/`, base).href }));
}
