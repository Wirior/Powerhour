import { describe, expect, it } from "vitest";
import { buildPlaylist, clipMatchesTags, toggleTag, type PlaylistClip, type PlaylistTag } from "@/lib/playlist";

const tags: PlaylistTag[] = [
  { id: "jour", category_id: "mello", exclusive_group: "jour" },
  { id: "jourtext", category_id: "mello", exclusive_group: "jour" },
  { id: "esc", category_id: "mello", exclusive_group: null },
];
const clipTags = { a: ["jour"], b: ["jourtext"], c: ["esc"], d: [], e: ["jour", "esc"] };
const match = (id: string, sel: string[], cat = "mello") => clipMatchesTags(id, cat, tags, new Set(sel), clipTags);

describe("tag filtering", () => {
  it("only includes clips with a selected tag", () => {
    expect(match("c", ["esc"])).toBe(true);
    expect(match("a", ["esc"])).toBe(false);
    expect(match("d", ["esc", "jour"])).toBe(false);
  });
  it("excludes Jour clips when JourText is selected, even if another tag matches", () => {
    expect(match("e", ["jourtext", "esc"])).toBe(false);
    expect(match("e", ["jour", "esc"])).toBe(true);
  });
  it("categories without tags include every clip", () => {
    expect(match("d", [], "annat")).toBe(true);
  });
  it("picking JourText deselects Jour, but keeps other tags", () => {
    expect(toggleTag(["jour", "esc"], tags[1]!, tags)).toEqual(["esc", "jourtext"]);
  });
  it("buildPlaylist applies the tag filter", () => {
    const clip = (id: string): PlaylistClip => ({ id, category_id: "mello", title: id, artist: null, year: null, duration_seconds: 60, priority: 5, file_path: id, is_active: true });
    const p = buildPlaylist(["a", "b", "c"].map(clip), [], { categoryIds: ["mello"], targetSeconds: 9999, maxTracks: 0, trueRandom: true, tags, selectedTagIds: ["jourtext"], clipTags });
    expect(p.entries.map((e) => (e.kind === "clip" ? e.clip.id : ""))).toEqual(["b"]);
  });
});
