export interface IndexEntry { id: string; folder: string; name: string; tags: string[]; model_type: string }

/** objects-index.json: deterministic, sorted by id (Requirement 73.1). */
export function serializeIndex(entries: IndexEntry[]): string {
  const sorted = [...entries]
    .map((e) => ({ folder: e.folder, id: e.id, model_type: e.model_type, name: e.name, tags: [...e.tags] }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return JSON.stringify(sorted, null, 2) + "\n";
}
