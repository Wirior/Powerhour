// Picks what plays next after a single clip/video ends.
// Same category first, then any other category. Skips items already seen this session.
export type NextCandidate = { id: string; category_id?: string | null };

export function pickNext<T extends NextCandidate>(
  current: NextCandidate,
  pool: T[],
  seen: Set<string>,
  rng: () => number = Math.random,
): T | null {
  const others = pool.filter((p) => p.id !== current.id);
  const fresh = others.filter((p) => !seen.has(p.id));
  const base = fresh.length ? fresh : others;
  const same = base.filter((p) => current.category_id != null && p.category_id === current.category_id);
  const from = same.length ? same : base;
  if (!from.length) return null;
  return from[Math.floor(rng() * from.length)] ?? null;
}

/** Auto-play only applies to individual clips; a whole powerhour is watched start to finish. */
export function autoPlaysNext(kind: string): boolean {
  return kind === "clip";
}

/** Seconds the "Nästa om" countdown runs before the next clip starts by itself. */
export const AUTOPLAY_DELAY_SECONDS = 5;
