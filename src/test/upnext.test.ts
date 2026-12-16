import { describe, expect, it } from "vitest";
import { AUTOPLAY_DELAY_SECONDS, autoPlaysNext, pickNext } from "@/lib/upnext";

const c = (id: string, cat: string) => ({ id, category_id: cat });

describe("pickNext", () => {
  it("prefers the same category", () => {
    const pool = [c("a", "mello"), c("b", "mello"), c("x", "annat")];
    for (let i = 0; i < 50; i++) expect(pickNext(pool[0]!, pool, new Set())?.id).toBe("b");
  });
  it("falls back to other categories when the category is used up", () => {
    const pool = [c("a", "mello"), c("b", "mello"), c("x", "annat")];
    expect(pickNext(pool[0]!, pool, new Set(["b"]))?.id).toBe("x");
  });
  it("never picks the current item", () => {
    expect(pickNext(c("a", "m"), [c("a", "m")], new Set())).toBeNull();
  });
});

describe("autoPlaysNext", () => {
  it("is on for individual clips", () => {
    expect(autoPlaysNext("clip")).toBe(true);
  });
  it("is off for whole powerhours", () => {
    expect(autoPlaysNext("video")).toBe(false);
});

describe("AUTOPLAY_DELAY_SECONDS", () => {
  it("waits 5 seconds before starting the next clip", () => {
    expect(AUTOPLAY_DELAY_SECONDS).toBe(5);
  });
});
});
