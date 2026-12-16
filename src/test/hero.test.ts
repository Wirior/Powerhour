import { describe, expect, it } from "vitest";
import { HERO_LABELS, heroPools, pickHero } from "@/lib/hero";

type V = { id: string; title: string };

const videos: V[] = [
  { id: "v1", title: "Powerhour 2026" },
  { id: "v2", title: "Powerhour 2025" },
  { id: "v3", title: "Powerhour 2024" },
];

describe("heroPools", () => {
  it("drops ids that are not powerhours (clips, deleted videos)", () => {
    const pools = heroPools(videos, ["clip-9", "v2"], ["nope"]);
    const all = pools.flatMap((p) => p.items.map((v) => v.id));
    expect(all).not.toContain("clip-9");
    expect(all).not.toContain("nope");
    expect(all).toContain("v2");
  });

  it("only ever offers powerhours, never clips", () => {
    const pools = heroPools(videos, ["c1", "c2", "v1"], ["c3", "v3"]);
    for (const p of pools) for (const item of p.items) {
      expect(videos.some((v) => v.id === item.id)).toBe(true);
    }
  });

  it("falls back to the newest uploads when nothing was played and nothing is popular", () => {
    const pools = heroPools(videos, [], [], 2);
    expect(pools).toHaveLength(1);
    expect(pools[0]?.label).toBe(HERO_LABELS.newest);
    expect(pools[0]?.items.map((v) => v.id)).toEqual(["v1", "v2"]);
  });

  it("keeps the three labels separate", () => {
    const pools = heroPools(videos, ["v1"], ["v2"], 3);
    expect(pools.map((p) => p.label)).toEqual([HERO_LABELS.recent, HERO_LABELS.popular, HERO_LABELS.newest]);
  });

  it("removes duplicates inside a pool", () => {
    const pools = heroPools(videos, ["v1", "v1", "v1"], []);
    expect(pools[0]?.items.map((v) => v.id)).toEqual(["v1"]);
  });
});

describe("pickHero", () => {
  it("returns nothing when there is no powerhour to show", () => {
    expect(pickHero(heroPools([], ["v1"], ["v2"]))).toBeNull();
    expect(pickHero([])).toBeNull();
  });

  it("picks from the recently played pool first when the random draw is lowest", () => {
    const pick = pickHero(heroPools(videos, ["v1"], ["v2"], 3), () => 0);
    expect(pick?.item.id).toBe("v1");
    expect(pick?.label).toBe(HERO_LABELS.recent);
  });

  it("picks from the newest pool when the random draw is highest", () => {
    const pick = pickHero(heroPools(videos, ["v1"], ["v2"], 3), () => 0.999999);
    expect(pick?.label).toBe(HERO_LABELS.newest);
    expect(pick?.item.id).toBe("v3");
  });

  it("only returns powerhours that exist", () => {
    for (let i = 0; i < 50; i++) {
      const pick = pickHero(heroPools(videos, ["v1", "v2"], ["v3"], 3));
      expect(pick).not.toBeNull();
      expect(videos.some((v) => v.id === pick?.item.id)).toBe(true);
    }
  });
});
