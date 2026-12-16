// Pure playlist generator, ported from the Python prototype (GeneratePlaylist.py).

export type PlaylistClip = {
  id: string;
  category_id: string;
  title: string;
  artist: string | null;
  year: number | null;
  duration_seconds: number;
  priority: number;
  file_path: string;
  is_active: boolean;
};

export type PlaylistBookend = {
  id: string;
  category_id: string;
  placement: "start" | "end";
  position: number;
  title: string;
  file_path: string;
  duration_seconds: number;
};

export type PlaylistTag = { id: string; category_id: string; exclusive_group: string | null };

export type PlaylistSettings = {
  categoryIds: string[];
  targetSeconds: number;
  maxTracks: number; // 0 = no limit
  trueRandom: boolean;
  /** All tags that exist, and which ones the user picked. Omit to skip tag filtering. */
  tags?: PlaylistTag[];
  selectedTagIds?: string[];
  /** clip id -> tag ids */
  clipTags?: Record<string, string[]>;
};

/**
 * Tag rule: in a category that has tags, a clip is only included if it has at
 * least one selected tag. A clip is excluded if it carries a tag from an
 * exclusive group (e.g. Jour/JourText) where another tag of that group is selected.
 */
export function clipMatchesTags(
  clipId: string,
  categoryId: string,
  tags: PlaylistTag[],
  selected: Set<string>,
  clipTags: Record<string, string[]>,
): boolean {
  const catTags = tags.filter((t) => t.category_id === categoryId);
  if (catTags.length === 0) return true;
  const own = clipTags[clipId] ?? [];
  if (!own.some((id) => selected.has(id))) return false;
  for (const id of own) {
    const t = catTags.find((x) => x.id === id);
    if (!t?.exclusive_group || selected.has(id)) continue;
    if (catTags.some((o) => o.exclusive_group === t.exclusive_group && selected.has(o.id))) return false;
  }
  return true;
}

/** Toggle a tag in the selection; picking one in an exclusive group drops its siblings. */
export function toggleTag(selected: string[], tag: PlaylistTag, all: PlaylistTag[]): string[] {
  if (selected.includes(tag.id)) return selected.filter((x) => x !== tag.id);
  const siblings = tag.exclusive_group
    ? new Set(all.filter((t) => t.id !== tag.id && t.category_id === tag.category_id && t.exclusive_group === tag.exclusive_group).map((t) => t.id))
    : new Set<string>();
  return [...selected.filter((x) => !siblings.has(x)), tag.id];
}

export type PlaylistEntry =
  | { kind: "start" | "end"; bookend: PlaylistBookend }
  | { kind: "clip"; clip: PlaylistClip };

export type Playlist = {
  entries: PlaylistEntry[];
  totalSeconds: number;
  startCategoryId: string | null;
  endCategoryId: string | null;
};

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * One selected category: use that category's start/end clips.
 * Several categories: pick start and end independently at random among
 * the selected categories that have them.
 */
export function pickBookendCategory(
  categoryIds: string[],
  bookends: PlaylistBookend[],
  placement: "start" | "end",
  rng: () => number,
): string | null {
  const candidates = categoryIds.filter((c) =>
    bookends.some((b) => b.category_id === c && b.placement === placement),
  );
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rng() * candidates.length)] ?? null;
}

export function buildPlaylist(
  clips: PlaylistClip[],
  bookends: PlaylistBookend[],
  settings: PlaylistSettings,
  rng: () => number = Math.random,
): Playlist {
  const selected = new Set(settings.categoryIds);
  const startCat = pickBookendCategory(settings.categoryIds, bookends, "start", rng);
  const endCat = pickBookendCategory(settings.categoryIds, bookends, "end", rng);
  const byPos = (a: PlaylistBookend, b: PlaylistBookend) => a.position - b.position;
  const starts = bookends.filter((b) => b.placement === "start" && b.category_id === startCat).sort(byPos);
  const ends = bookends.filter((b) => b.placement === "end" && b.category_id === endCat).sort(byPos);

  let total = [...starts, ...ends].reduce((s, b) => s + Number(b.duration_seconds), 0);
  const selTags = new Set(settings.selectedTagIds ?? []);
  const pool = clips.filter((c) => c.is_active && selected.has(c.category_id) &&
    (!settings.tags || clipMatchesTags(c.id, c.category_id, settings.tags, selTags, settings.clipTags ?? {})));
  const chosen: PlaylistClip[] = [];
  const weightOf = (c: PlaylistClip) => (settings.trueRandom ? 1 : Math.max(0, c.priority));

  while (
    total < settings.targetSeconds &&
    (settings.maxTracks === 0 || chosen.length < settings.maxTracks) &&
    pool.length > 0
  ) {
    const weights = pool.map(weightOf);
    const sum = weights.reduce((a, b) => a + b, 0);
    if (sum <= 0) break;
    let r = rng() * sum;
    let idx = 0;
    for (; idx < pool.length - 1; idx++) {
      r -= weights[idx]!;
      if (r < 0) break;
    }
    const clip = pool.splice(idx, 1)[0]!;
    chosen.push(clip);
    total += Number(clip.duration_seconds);
  }

  const entries: PlaylistEntry[] = [
    ...starts.map((b) => ({ kind: "start" as const, bookend: b })),
    ...shuffle(chosen, rng).map((c) => ({ kind: "clip" as const, clip: c })),
    ...ends.map((b) => ({ kind: "end" as const, bookend: b })),
  ];
  return { entries, totalSeconds: total, startCategoryId: startCat, endCategoryId: endCat };
}
