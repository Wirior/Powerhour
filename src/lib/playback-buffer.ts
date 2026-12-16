export const BUFFER_TARGET_SECONDS = 10;
export const BUFFER_LOW_SECONDS = 5;
export const NEXT_PREBUFFER_WINDOW_SECONDS = 5;
export type BufferedRange = { start: number; end: number };

export function readBuffered(ranges: TimeRanges): BufferedRange[] {
  return Array.from({ length: ranges.length }, (_, i) => ({ start: ranges.start(i), end: ranges.end(i) }));
}

export function bufferedAhead(ranges: BufferedRange[], time: number): number {
  const range = ranges.find((r) => time >= r.start && time <= r.end);
  return range ? Math.max(0, range.end - time) : 0;
}

// Hysteresis keeps the next metadata request from restarting around one threshold.
export function allowNextPreload(ahead: number, alreadyLoading: boolean, waiting: boolean): boolean {
  return !waiting && ahead >= (alreadyLoading ? BUFFER_LOW_SECONDS : BUFFER_TARGET_SECONDS);
}

export function nextPreloadMode(ranges: BufferedRange[], time: number, duration: number, alreadyLoading: boolean, waiting: boolean): "none" | "metadata" | "auto" {
  if (waiting) return "none";
  const ahead = bufferedAhead(ranges, time);
  const remaining = duration - time;
  const fullyBuffered = Number.isFinite(duration) && duration > 0 && remaining >= 0 &&
    ranges.some((range) => range.start <= time && range.end >= duration - 0.1);
  if (fullyBuffered || (remaining > 0 && remaining <= NEXT_PREBUFFER_WINDOW_SECONDS && ahead >= BUFFER_LOW_SECONDS)) return "auto";
  return allowNextPreload(ahead, alreadyLoading, false) ? "metadata" : "none";
}

export function seekPosition(starts: number[], durations: number[], total: number, requested: number) {
  const time = Math.max(0, Math.min(total, requested));
  let index = starts.findIndex((start, i) => time >= start && time < start + (durations[i] ?? 0));
  if (index < 0) index = Math.max(0, starts.length - 1);
  return { index, time: Math.max(0, Math.min(durations[index] ?? 0, time - (starts[index] ?? 0))) };
}