import { describe, expect, it } from "vitest";
import { allowNextPreload, bufferedAhead, nextPreloadMode, seekPosition } from "@/lib/playback-buffer";

describe("Playback download priority", () => {
  it("prebuffers the next video immediately when the remaining current video is fully buffered", () => {
    expect(nextPreloadMode([{ start: 0, end: 60 }], 10, 60, false, false)).toBe("auto");
    expect(nextPreloadMode([{ start: 0, end: 60 }], 58, 60, true, false)).toBe("auto");
  });
  it("starts video prebuffering in the final five seconds with the remainder safely buffered", () => {
    expect(nextPreloadMode([{ start: 0, end: 60 }], 55, 60, false, false)).toBe("auto");
    expect(nextPreloadMode([{ start: 0, end: 59.5 }], 55, 60, false, false)).toBe("none");
    expect(nextPreloadMode([{ start: 0, end: 59 }], 49, 60, false, false)).toBe("metadata");
  });
  it("cancels prebuffering when seeking or waiting even if the video was fully buffered", () => {
    expect(nextPreloadMode([{ start: 0, end: 60 }], 58, 60, true, true)).toBe("none");
  });
  it("does not treat a disconnected end range as a fully buffered remainder", () => {
    expect(nextPreloadMode([{ start: 0, end: 20 }, { start: 50, end: 60 }], 10, 60, false, false)).toBe("metadata");
  });
  it("only begins next metadata after the current video has ten seconds ahead", () => {
    expect(allowNextPreload(9.99, false, false)).toBe(false);
    expect(allowNextPreload(10, false, false)).toBe(true);
  });
  it("releases background loading below the five-second margin", () => {
    expect(allowNextPreload(5, true, false)).toBe(true);
    expect(allowNextPreload(4.99, true, false)).toBe(false);
  });
  it("never competes with a waiting or seeking current video", () => {
    expect(allowNextPreload(100, true, true)).toBe(false);
  });
  it("does not mistake a later disconnected range for buffered data at the playhead", () => {
    const ranges = [{ start: 0, end: 10 }, { start: 50, end: 70 }];
    expect(bufferedAhead(ranges, 5)).toBe(5);
    expect(bufferedAhead(ranges, 25)).toBe(0);
    expect(bufferedAhead(ranges, 55)).toBe(15);
  });
  it("targets the selected clip and position directly, including timeline boundaries", () => {
    expect(seekPosition([0, 60, 120], [60, 60, 60], 180, 135)).toEqual({ index: 2, time: 15 });
    expect(seekPosition([0, 60, 120], [60, 60, 60], 180, 60)).toEqual({ index: 1, time: 0 });
    expect(seekPosition([0, 60, 120], [60, 60, 60], 180, -10)).toEqual({ index: 0, time: 0 });
  });
});