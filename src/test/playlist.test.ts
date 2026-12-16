import { describe, expect, it } from "vitest";
import { buildPlaylist, type PlaylistBookend, type PlaylistClip } from "@/lib/playlist";

const clip = (id: string, cat: string, dur = 120, priority = 5, active = true): PlaylistClip => ({
  id, category_id: cat, title: id, artist: null, year: null,
  duration_seconds: dur, priority, file_path: id, is_active: active,
});
const bookend = (id: string, cat: string, placement: "start" | "end", dur = 30, position = 0): PlaylistBookend => ({
  id, category_id: cat, placement, position, title: id, file_path: id, duration_seconds: dur,
});

const many = (cat: string, n: number, dur = 120) => Array.from({ length: n }, (_, i) => clip(`${cat}${i}`, cat, dur));

describe("buildPlaylist", () => {
  it("fills up to (at least) the target length of 60 minutes", () => {
    const p = buildPlaylist(many("mello", 60), [], { categoryIds: ["mello"], targetSeconds: 3600, maxTracks: 0, trueRandom: true });
    expect(p.totalSeconds).toBeGreaterThanOrEqual(3600);
    expect(p.entries.length).toBe(30); // 30 × 120 s = 3600 s
  });

  it("stops at max number of clips", () => {
    const p = buildPlaylist(many("mello", 60), [], { categoryIds: ["mello"], targetSeconds: 3600, maxTracks: 5, trueRandom: true });
    expect(p.entries.filter((e) => e.kind === "clip").length).toBe(5);
  });

  it("counts start and end clips towards the target", () => {
    const b = [bookend("s", "mello", "start", 600), bookend("e", "mello", "end", 600)];
    const p = buildPlaylist(many("mello", 60), b, { categoryIds: ["mello"], targetSeconds: 3600, maxTracks: 0, trueRandom: true });
    expect(p.entries.filter((e) => e.kind === "clip").length).toBe(20); // 1200 + 20 × 120
  });

  it("uses the selected category's own start and end when only one category is chosen", () => {
    const b = [
      bookend("s1", "mello", "start"), bookend("e1", "mello", "end"),
      bookend("s2", "annat", "start"), bookend("e2", "annat", "end"),
    ];
    const p = buildPlaylist(many("mello", 10), b, { categoryIds: ["mello"], targetSeconds: 600, maxTracks: 0, trueRandom: true });
    expect(p.entries[0]).toMatchObject({ kind: "start", bookend: { id: "s1" } });
    expect(p.entries.at(-1)).toMatchObject({ kind: "end", bookend: { id: "e1" } });
  });

  it("picks start and end only among the selected categories when several are chosen", () => {
    const b = [
      bookend("s1", "mello", "start"), bookend("e1", "mello", "end"),
      bookend("s2", "annat", "start"), bookend("e2", "annat", "end"),
      bookend("s3", "other", "start"), bookend("e3", "other", "end"),
    ];
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const p = buildPlaylist([...many("mello", 5), ...many("annat", 5)], b, { categoryIds: ["mello", "annat"], targetSeconds: 300, maxTracks: 0, trueRandom: true });
      const s = p.entries[0];
      if (s?.kind === "start") seen.add(s.bookend.id);
    }
    expect([...seen].sort()).toEqual(["s1", "s2"]);
  });

  it("never picks inactive clips or clips from unselected categories", () => {
    const clips = [clip("a", "mello", 120, 5, false), clip("b", "annat"), clip("c", "mello")];
    const p = buildPlaylist(clips, [], { categoryIds: ["mello"], targetSeconds: 3600, maxTracks: 0, trueRandom: true });
    expect(p.entries.map((e) => (e.kind === "clip" ? e.clip.id : ""))).toEqual(["c"]);
  });

  it("weighted mode never picks priority-0 clips", () => {
    const clips = [clip("zero", "mello", 120, 0), clip("one", "mello", 120, 1)];
    const p = buildPlaylist(clips, [], { categoryIds: ["mello"], targetSeconds: 3600, maxTracks: 0, trueRandom: false });
    expect(p.entries.map((e) => (e.kind === "clip" ? e.clip.id : ""))).toEqual(["one"]);
  });
});
