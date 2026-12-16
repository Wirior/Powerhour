import { useEffect, useState, type RefObject } from "react";
import { nextPreloadMode, readBuffered, type BufferedRange } from "@/lib/playback-buffer";

export function usePlaybackBuffer(videoRef: RefObject<HTMLVideoElement | null>, key: string | undefined, nextUrl: string | undefined, nextKey: string | undefined) {
  const [buffered, setBuffered] = useState<Record<string, BufferedRange[]>>({});
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !key) return;
    let next: HTMLVideoElement | undefined;
    let waiting = true;
    const publishRanges = (itemKey: string, ranges: BufferedRange[]) => {
      setBuffered((previous) => {
        if (JSON.stringify(previous[itemKey]) === JSON.stringify(ranges)) return previous;
        return { ...previous, [itemKey]: ranges };
      });
    };
    const updateNext = () => {
      if (next && nextKey) publishRanges(nextKey, readBuffered(next.buffered));
    };
    const cancelNext = () => {
      if (!next) return;
      next.removeEventListener("progress", updateNext);
      next.removeAttribute("src");
      next.load(); // Abort the background request, not just hide its element.
      next = undefined;
      if (nextKey) publishRanges(nextKey, []);
    };
    const update = () => {
      const ranges = readBuffered(video.buffered);
      publishRanges(key, ranges);
      const mode = nextPreloadMode(ranges, video.currentTime, video.duration, !!next, waiting || video.seeking || video.readyState < 3);
      if (!nextUrl || mode === "none") {
        cancelNext();
        return;
      }
      if (!next) {
        next = document.createElement("video");
        next.preload = mode;
        next.muted = true;
        next.crossOrigin = "anonymous";
        next.addEventListener("progress", updateNext);
        next.src = nextUrl;
        next.load();
      } else if (next.preload !== mode) {
        // Changing the hint lets the browser continue the existing request without resetting it.
        next.preload = mode;
      }
      updateNext();
    };
    const onWaiting = () => { waiting = true; cancelNext(); update(); };
    const onReady = () => { waiting = false; update(); };
    video.addEventListener("waiting", onWaiting);
    video.addEventListener("seeking", onWaiting);
    video.addEventListener("playing", onReady);
    video.addEventListener("canplay", onReady);
    video.addEventListener("progress", update);
    // Read continuously: browsers can update buffered without firing progress every frame.
    const timer = window.setInterval(update, 250);
    update();
    return () => {
      window.clearInterval(timer);
      video.removeEventListener("waiting", onWaiting);
      video.removeEventListener("seeking", onWaiting);
      video.removeEventListener("playing", onReady);
      video.removeEventListener("canplay", onReady);
      video.removeEventListener("progress", update);
      cancelNext();
    };
  }, [key, nextUrl, nextKey, videoRef]);
  return buffered;
}