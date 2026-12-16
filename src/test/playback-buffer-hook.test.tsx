import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePlaybackBuffer } from "@/hooks/usePlaybackBuffer";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

it("publishes actual next-video ranges under the next item's key and clears cancelled data", () => {
  vi.useFakeTimers();
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  const video = document.createElement("video");
  Object.defineProperties(video, {
    duration: { value: 60 }, currentTime: { value: 50 }, readyState: { value: 4 },
    buffered: { value: { length: 1, start: () => 0, end: () => 60 } },
  });
  const create = document.createElement.bind(document);
  let next: HTMLVideoElement | undefined;
  vi.spyOn(document, "createElement").mockImplementation((tag, options) => {
    const element = create(tag, options);
    if (tag === "video") {
      next = element as HTMLVideoElement;
      Object.defineProperty(next, "buffered", { value: { length: 1, start: () => 0, end: () => 8 } });
    }
    return element;
  });
  const videoRef = { current: video };
  const { result } = renderHook(() => usePlaybackBuffer(videoRef, "current", "https://example.test/next.mp4", "next"));
  act(() => { video.dispatchEvent(new Event("canplay")); });
  expect(next?.preload).toBe("auto");
  expect(result.current["next"]).toEqual([{ start: 0, end: 8 }]);
  expect(result.current["current"]).toEqual([{ start: 0, end: 60 }]);
  act(() => { video.dispatchEvent(new Event("waiting")); });
  expect(result.current["next"]).toEqual([]);
});