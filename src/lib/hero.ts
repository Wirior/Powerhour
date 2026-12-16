/**
 * Hero ("blickfånget") selection.
 *
 * The featured box only ever shows powerhours (long-form videos), never clips.
 * It rotates between three pools so the page does not look identical every visit:
 * what you played recently, what is popular right now, and the newest uploads.
 */

export type HeroPool<T> = { label: string; items: T[] };

export type HeroPick<T> = { item: T; label: string };

export const HERO_LABELS = {
  recent: "Du spelade nyligen",
  popular: "Populär just nu",
  newest: "Senaste powerhour",
} as const;

function dedupe<T>(ids: T[]): T[] {
  return [...new Set(ids)];
}

/**
 * Build the pools the hero may draw from. `videos` must be newest first.
 * Ids that do not match a known powerhour (e.g. clip ids, or deleted videos) are dropped.
 */
export function heroPools<T extends { id: string }>(
  videos: T[],
  recentIds: string[],
  popularIds: string[],
  newestCount = 8,
): HeroPool<T>[] {
  const byId = new Map(videos.map((v) => [v.id, v]));
  const take = (ids: string[]) =>
    dedupe(ids).map((id) => byId.get(id)).filter((v): v is T => !!v);

  return [
    { label: HERO_LABELS.recent, items: take(recentIds) },
    { label: HERO_LABELS.popular, items: take(popularIds) },
    { label: HERO_LABELS.newest, items: take(videos.slice(0, newestCount).map((v) => v.id)) },
  ].filter((p) => p.items.length > 0);
}

/** Pick one powerhour at random, first a pool then a video inside it. */
export function pickHero<T extends { id: string }>(
  pools: HeroPool<T>[],
  rand: () => number = Math.random,
): HeroPick<T> | null {
  const usable = pools.filter((p) => p.items.length > 0);
  if (!usable.length) return null;
  const pool = usable[Math.floor(rand() * usable.length)] ?? usable[0]!;
  const item = pool.items[Math.floor(rand() * pool.items.length)] ?? pool.items[0]!;
  return { item, label: pool.label };
}
