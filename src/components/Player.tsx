import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ArrowLeft, Maximize, Minimize, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDuration, logPlay, type PlayKind } from "@/lib/media";
import { AUTOPLAY_DELAY_SECONDS } from "@/lib/upnext";
import { usePlaybackBuffer } from "@/hooks/usePlaybackBuffer";
import { seekPosition, type BufferedRange } from "@/lib/playback-buffer";

export type PlayerItem = {
  key: string;
  url: string;
  title: string;
  subtitle?: string | undefined;
  duration: number;
  kind: "start" | "clip" | "end" | "single";
  /** Which library item this really is, so playing it can be recorded. */
  logAs?: { kind: PlayKind; id: string } | undefined;
};

/** prefetch starts buffering the next clip and returns a cancel function. */
export type UpNext = { title: string; subtitle?: string | undefined; go: () => void; prefetch?: () => () => void };
type Props = { items: PlayerItem[]; heading?: string | undefined; upNext?: UpNext | undefined; backTo?: string | undefined; onBack?: (() => void) | undefined };

export function Player({ items, heading, upNext, backTo, onBack }: Props) {
  const qc = useQueryClient();
  const router = useRouter();
  const goBack = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    if (onBack) onBack();
    else if (backTo) void router.navigate({ to: backTo });
    else if (window.history.length > 1) router.history.back();
  }, [router, backTo, onBack]);
  const [countdown, setCountdown] = useState<number | null>(null);
  useEffect(() => { setCountdown(null); }, [items]);
  const [autoplay, setAutoplay] = useState(true);
  useEffect(() => { setAutoplay(localStorage.getItem("ph-autoplay") !== "0"); }, []);
  const toggleAutoplay = () => setAutoplay((a) => { localStorage.setItem("ph-autoplay", a ? "0" : "1"); return !a; });
  // Each item is recorded once per playlist, the first time it actually plays.
  const loggedRef = useRef<Set<string>>(new Set());
  useEffect(() => { loggedRef.current = new Set(); }, [items]);
  const logOnce = useCallback((it: PlayerItem | undefined) => {
    if (!it?.logAs) return;
    if (loggedRef.current.has(it.key)) return;
    loggedRef.current.add(it.key);
    void logPlay(it.logAs.kind, it.logAs.id).then(() => {
      void qc.invalidateQueries({ queryKey: ["popular"] });
      void qc.invalidateQueries({ queryKey: ["recent-plays"] });
    });
  }, [qc]);
  useEffect(() => {
    if (countdown == null || !upNext) return;
    if (countdown <= 0) { goingRef.current = true; setCountdown(null); upNext.go(); return; }
    const t = window.setTimeout(() => setCountdown((c) => (c == null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown, upNext]);
  const videoRef = useRef<HTMLVideoElement>(null);
  const wantsPlayback = useRef(true);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [seekStart, setSeekStart] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Buffer the next clip from ~20 s before the end and through the countdown; drop it if the viewer cancels or leaves.
  const cur = items[idx];
  const counting = countdown != null || (autoplay && idx === items.length - 1 && !!cur && cur.duration - time <= 20 && time > 0);
  const goingRef = useRef(false);
  useEffect(() => {
    if (!counting || !upNext?.prefetch) return;
    const cancel = upNext.prefetch();
    return () => { if (!goingRef.current) cancel(); };
  }, [counting, upNext]);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [idle, setIdle] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const idleTimer = useRef<number | undefined>(undefined);

  const current = items[idx];
  const buffered = usePlaybackBuffer(videoRef, current?.key, items[idx + 1]?.url, items[idx + 1]?.key);

  // Keep the screen awake while playing (projector use).
  useEffect(() => {
    if (!playing || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const req = () => { void navigator.wakeLock.request("screen").then((l) => { if (cancelled) void l.release(); else lock = l; }).catch(() => {}); };
    const onVis = () => { if (document.visibilityState === "visible") req(); };
    req();
    document.addEventListener("visibilitychange", onVis);
    return () => { cancelled = true; document.removeEventListener("visibilitychange", onVis); void lock?.release(); };
  }, [playing]);

  // On leave: stop the video download and audio so they don't hold the browser's connections and stall the next page.
  useEffect(() => () => {
    const v = videoRef.current;
    if (v) { v.pause(); v.removeAttribute("src"); v.load(); }
    const ctx = audioRef.current?.ctx; if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
  }, []);

  // Loudness leveling: route each video through a compressor so loud and quiet songs sound similar.
  const audioRef = useRef<{ ctx: AudioContext; comp: DynamicsCompressorNode } | null>(null);
  const hookAudio = useCallback((v: HTMLVideoElement) => {
    try {
      if (!audioRef.current) {
        const ctx = new AudioContext();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -24; comp.knee.value = 12; comp.ratio.value = 6;
        comp.attack.value = 0.005; comp.release.value = 0.25;
        const gain = ctx.createGain(); gain.gain.value = 1.4;
        comp.connect(gain).connect(ctx.destination);
        audioRef.current = { ctx, comp };
      }
      const { ctx, comp } = audioRef.current;
      if ((v as HTMLVideoElement & { _ph?: boolean })._ph) { void ctx.resume(); return; }
      (v as HTMLVideoElement & { _ph?: boolean })._ph = true;
      ctx.createMediaElementSource(v).connect(comp);
      void ctx.resume();
    } catch { /* fall back to plain playback */ }
  }, []);
  useEffect(() => () => { void audioRef.current?.ctx.close(); }, []);
  const offsets = useMemo(() => {
    const o: number[] = []; let acc = 0;
    for (const it of items) { o.push(acc); acc += it.duration || 0; }
    return { starts: o, total: acc };
  }, [items]);
  const elapsed = (offsets.starts[idx] ?? 0) + time;

  useEffect(() => { wantsPlayback.current = true; setIdx(0); setTime(0); setSeekStart(0); pendingSeek.current = null; }, [items]);

  const go = useCallback((i: number) => {
    if (i < 0 || i >= items.length) return;
    wantsPlayback.current = true;
    pendingSeek.current = null;
    setIdx(i); setTime(0); setSeekStart(0);
  }, [items.length]);

  useEffect(() => {
    const v = videoRef.current; if (!v) return;
    v.volume = volume; v.muted = muted;
  }, [volume, muted, idx]);

  const toggle = useCallback(() => {
    const v = videoRef.current; if (!v) return;
    wantsPlayback.current = v.paused;
    if (v.paused) void v.play().catch(() => setPlaying(false)); else v.pause();
  }, []);

  const seekGlobal = (t: number) => {
    const { index: i, time: local } = seekPosition(offsets.starts, items.map((it) => it.duration), offsets.total, t);
    setTime(local);
    if (i !== idx) { wantsPlayback.current = true; pendingSeek.current = local; setSeekStart(local); setIdx(i); }
    else if (videoRef.current) {
      if (videoRef.current.readyState === 0) pendingSeek.current = local;
      else videoRef.current.currentTime = local;
    }
  };
  const pendingSeek = useRef<number | null>(null);

  const poke = useCallback(() => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 2500);
  }, []);

  const toggleFs = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void wrapRef.current?.requestFullscreen();
  }, []);
  useEffect(() => {
    const h = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  // Keyboard shortcuts (same as the Python prototype)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const v = videoRef.current; if (!v) return;
      poke();
      const d = v.duration || 0;
      switch (e.key) {
        case " ": case "k": e.preventDefault(); toggle(); break;
        case "j": v.currentTime = Math.max(0, v.currentTime - 10); break;
        case "l": v.currentTime = Math.min(d, v.currentTime + 10); break;
        case "ArrowLeft": e.preventDefault(); if (e.shiftKey) go(idx - 1); else v.currentTime = Math.max(0, v.currentTime - 5); break;
        case "ArrowRight": e.preventDefault(); if (e.shiftKey) go(idx + 1); else v.currentTime = Math.min(d, v.currentTime + 5); break;
        case "ArrowUp": e.preventDefault(); setVolume((x) => Math.min(1, x + 0.1)); break;
        case "ArrowDown": e.preventDefault(); setVolume((x) => Math.max(0, x - 0.1)); break;
        case "m": setMuted((x) => !x); break;
        case "f": toggleFs(); break;
        case "0": case "Home": v.currentTime = 0; break;
        case "End": v.currentTime = Math.max(0, d - 0.1); break;
        case "-": v.currentTime = Math.max(0, d - 4); break;
        case ".": if (v.paused) v.currentTime = Math.min(d, v.currentTime + 1 / 30); break;
        case ",": if (v.paused) v.currentTime = Math.max(0, v.currentTime - 1 / 30); break;
        default:
          if (/^[1-9]$/.test(e.key)) v.currentTime = d * (Number(e.key) / 10);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, idx, poke, toggle, toggleFs]);

  if (!current) return <div className="grid aspect-video place-items-center rounded-xl bg-card text-muted-foreground">Inget att spela</div>;

  const showChrome = !idle || !playing;

  return (
    <div
      ref={wrapRef}
      onMouseMove={poke}
      className={cn("group relative overflow-hidden bg-video-bg", fullscreen ? "h-screen w-full" : "mx-auto aspect-video w-[min(100%,calc((100vh-8rem)*16/9))] rounded-xl", !showChrome && "cursor-none")}
    >
      <video
        ref={videoRef}
        src={seekStart > 0 ? `${current.url.split("#")[0]}#t=${seekStart}` : current.url}
        autoPlay
        preload="auto"
        playsInline
        crossOrigin="anonymous"
        className="h-full w-full bg-video-bg object-contain"
        onClick={toggle}
        onLoadedMetadata={(e) => { if (pendingSeek.current != null) { e.currentTarget.currentTime = pendingSeek.current; pendingSeek.current = null; } }}
        onCanPlay={(e) => { if (wantsPlayback.current) void e.currentTarget.play().catch(() => setPlaying(false)); }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={(e) => { hookAudio(e.currentTarget); setPlaying(true); poke(); logOnce(current); }}
        onPause={() => setPlaying(false)}
        onEnded={() => { if (idx >= items.length - 1) { if (upNext && autoplay) setCountdown(AUTOPLAY_DELAY_SECONDS); } else go(idx + 1); }}
      />

      <div className={cn("pointer-events-none absolute inset-0 bg-scrim transition-opacity duration-500", showChrome ? "opacity-100" : "opacity-0")} />

      {/* Title overlay with a back button (stays available in fullscreen) */}
      <div className={cn("absolute left-8 top-6 flex max-w-[70%] items-start gap-4 transition-opacity duration-500", showChrome ? "opacity-100" : "opacity-0")}>
        <button aria-label="Tillbaka" onClick={goBack} className="mt-0.5 shrink-0 rounded-full bg-overlay p-2.5 text-foreground backdrop-blur hover:bg-foreground/15">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          {heading && <p className="mb-1 text-xs font-semibold uppercase tracking-[0.2em] text-primary">{heading}</p>}
          <h1 className="truncate text-3xl font-bold text-foreground drop-shadow">{current.title}</h1>
          {current.subtitle && <p className="mt-1 text-sm text-foreground/80">{current.subtitle}</p>}
        </div>
      </div>

      {countdown != null && upNext && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-overlay backdrop-blur-sm">
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">Nästa om {countdown}</p>
            <p className="mt-2 text-2xl font-bold">{upNext.title}</p>
            {upNext.subtitle && <p className="text-sm text-muted-foreground">{upNext.subtitle}</p>}
            <div className="mt-5 flex justify-center gap-3">
              <button onClick={() => { goingRef.current = true; setCountdown(null); upNext.go(); }} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Spela nu</button>
              <button onClick={() => setCountdown(null)} className="rounded-md bg-secondary px-4 py-2 text-sm font-semibold">Avbryt</button>
            </div>
          </div>
        </div>
      )}

      {/* Controls */}
      <div className={cn("absolute inset-x-0 bottom-0 px-8 pb-5 transition-opacity duration-500", showChrome ? "opacity-100" : "opacity-0")}>
        <div className="mb-2 flex items-center justify-between text-xs tabular-nums text-foreground/85">
          <span>
            {items.length > 1 ? `${idx + 1} / ${items.length} · ` : ""}
            {formatDuration(elapsed)}
          </span>
          <span>{formatDuration(offsets.total)}</span>
        </div>
        <SegmentedBar items={items} starts={offsets.starts} total={offsets.total} elapsed={elapsed} buffered={buffered} onSeek={seekGlobal} />

        <div className="mt-4 grid grid-cols-3 items-center">
          <div className="flex items-center gap-2">
            <button aria-label={muted ? "Slå på ljud" : "Stäng av ljud"} onClick={() => setMuted((m) => !m)} className="rounded-full p-2 text-foreground hover:bg-foreground/10">
              {muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
            <input aria-label="Volym" type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume}
              onChange={(e) => { setVolume(Number(e.target.value)); setMuted(false); }}
              className="h-1 w-24 cursor-pointer accent-primary" />
          </div>
          <div className="flex items-center justify-center gap-3">
            <button aria-label="Föregående" onClick={() => go(idx - 1)} disabled={idx === 0} className="rounded-full bg-overlay p-3 text-foreground backdrop-blur hover:bg-foreground/15 disabled:opacity-40">
              <SkipBack className="h-5 w-5" />
            </button>
            <button aria-label={playing ? "Pausa" : "Spela"} onClick={toggle} className="grid h-14 w-14 place-items-center rounded-full bg-foreground text-background shadow-lg transition-transform hover:scale-105">
              {playing ? <Pause className="h-6 w-6" /> : <Play className="ml-0.5 h-6 w-6" />}
            </button>
            <button aria-label="Nästa" onClick={() => go(idx + 1)} disabled={idx >= items.length - 1} className="rounded-full bg-overlay p-3 text-foreground backdrop-blur hover:bg-foreground/15 disabled:opacity-40">
              <SkipForward className="h-5 w-5" />
            </button>
          </div>
          <div className="flex items-center justify-end gap-2">
            {upNext && (
              <button role="switch" aria-checked={autoplay} aria-label="Automatisk uppspelning" title={autoplay ? `Autouppspelning på – nästa: ${upNext.title}` : "Autouppspelning av"} onClick={toggleAutoplay} className="flex items-center gap-2 rounded-full px-2 py-1 text-xs text-foreground hover:bg-foreground/10">
                <span className={cn("relative h-4 w-8 rounded-full transition-colors", autoplay ? "bg-primary" : "bg-foreground/30")}>
                  <span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-foreground transition-all", autoplay ? "left-[18px]" : "left-0.5")} />
                </span>
                Autospela
              </button>
            )}
            <button aria-label="Helskärm" onClick={toggleFs} className="rounded-full p-2 text-foreground hover:bg-foreground/10">
              {fullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function SegmentedBar({ items, starts, total, elapsed, buffered, onSeek }: {
  items: PlayerItem[]; starts: number[]; total: number; elapsed: number; buffered: Record<string, BufferedRange[]>; onSeek: (t: number) => void;
}) {
  return (
    <div
      className="group/bar flex h-4 cursor-pointer items-center gap-[3px]"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        onSeek(((e.clientX - r.left) / r.width) * total);
      }}
    >
      {items.map((it, i) => {
        const fill = Math.min(1, Math.max(0, (elapsed - (starts[i] ?? 0)) / (it.duration || 1)));
        return (
          <div key={it.key + i} title={it.title} style={{ flexGrow: Math.max(it.duration, 1) }}
            className={cn("relative h-1 overflow-hidden rounded-full bg-foreground/25 transition-all group-hover/bar:h-1.5", it.kind !== "clip" && it.kind !== "single" && "bg-foreground/15")}>
            {(buffered[it.key] ?? []).map((range, rangeIndex) => {
              const start = Math.min(1, range.start / (it.duration || 1));
              const end = Math.min(1, range.end / (it.duration || 1));
              return <div key={rangeIndex} className="absolute inset-y-0 bg-foreground/45" style={{ left: `${start * 100}%`, width: `${Math.max(0, end - start) * 100}%` }} />;
            })}
            <div className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${fill * 100}%` }} />
          </div>
        );
      })}
    </div>
  );
}
