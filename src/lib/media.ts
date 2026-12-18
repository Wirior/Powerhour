import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { PlaylistBookend, PlaylistClip } from "@/lib/playlist";

export const BUCKET = "media";

export type Category = { id: string; name: string; slug: string; sort_order: number };
export type Clip = PlaylistClip & { thumbnail_path: string | null; created_at: string };
export type Video = {
  id: string; title: string; description: string | null; duration_seconds: number;
  file_path: string; thumbnail_path: string | null; created_at: string;
};
export type Bookend = PlaylistBookend;

export type Tag = { id: string; category_id: string; name: string; exclusive_group: string | null; sort_order: number };
export type Library = { categories: Category[]; clips: Clip[]; videos: Video[]; bookends: Bookend[]; tags: Tag[]; clipTags: Record<string, string[]> };

export const libraryQuery = queryOptions({
  queryKey: ["library"],
  queryFn: async (): Promise<Library> => {
    const [c, cl, v, b, t, ct] = await Promise.all([
      supabase.from("categories").select("*").order("sort_order"),
      supabase.from("clips").select("*").order("year", { ascending: true }),
      supabase.from("videos").select("*").order("created_at", { ascending: false }),
      supabase.from("category_bookends").select("*").order("position"),
      supabase.from("tags").select("id,category_id,name,exclusive_group,sort_order").order("sort_order"),
      supabase.from("clip_tags").select("clip_id,tag_id"),
    ]);
    for (const r of [c, cl, v, b, t, ct]) if (r.error) throw r.error;
    const clipTags: Record<string, string[]> = {};
    for (const r of ct.data ?? []) (clipTags[r.clip_id] ??= []).push(r.tag_id);
    return {
      categories: c.data as Category[],
      clips: cl.data as Clip[],
      videos: v.data as Video[],
      bookends: b.data as Bookend[],
      tags: (t.data ?? []) as Tag[],
      clipTags,
    };
  },
});

const urlCache = new Map<string, { url: string; exp: number }>();
/** Signed URLs for private files; cached until shortly before expiry. */
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  const now = Date.now();
  const fresh = [...new Set(paths)].filter((p) => p && (urlCache.get(p)?.exp ?? 0) <= now);
  if (fresh.length) {
    const ttl = 60 * 60 * 6;
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(fresh, ttl);
    if (error) throw error;
    for (const d of data ?? []) if (d.signedUrl && d.path) urlCache.set(d.path, { url: d.signedUrl, exp: now + (ttl - 600) * 1000 });
  }
  const out: Record<string, string> = {};
  for (const p of paths) { const u = urlCache.get(p)?.url; if (u) out[p] = u; }
  return out;
}

export const thumbsQuery = (paths: string[]) =>
  queryOptions({
    queryKey: ["thumbs", [...paths].sort()],
    queryFn: () => signedUrls(paths),
    staleTime: 1000 * 60 * 60,
  });

export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

/** Guess "Artist - Title" from a file name. */
export function guessFromFilename(name: string): { title: string; artist: string } {
  const base = name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2) return { artist: parts[0]!.trim(), title: parts.slice(1).join(" - ").trim() };
  // CamelCase → spaced
  return { artist: "", title: base.replace(/([a-zåäö])([A-ZÅÄÖ])/g, "$1 $2") };
}

/** Read duration and grab a thumbnail frame from a local video file. */
export function probeVideo(src: File | string, atFraction = 0.15): Promise<{ duration: number; thumb: Blob | null }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement("video");
    const url = typeof src === "string" ? src : URL.createObjectURL(src);
    v.preload = "metadata"; v.muted = true; v.crossOrigin = "anonymous"; v.src = url;
    const done = (r: { duration: number; thumb: Blob | null }) => {
      if (typeof src !== "string") URL.revokeObjectURL(url);
      resolve(r);
    };
    v.onerror = () => reject(new Error("Kunde inte läsa videon"));
    v.onloadedmetadata = () => { v.currentTime = Math.min(v.duration * atFraction, Math.max(0, v.duration - 0.5)); };
    v.onseeked = () => {
      try {
        const c = document.createElement("canvas");
        const w = 640; c.width = w; c.height = Math.round((v.videoHeight / v.videoWidth) * w) || 360;
        c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
        c.toBlob((b) => done({ duration: v.duration, thumb: b }), "image/jpeg", 0.8);
      } catch { done({ duration: v.duration, thumb: null }); }
    };
  });
}

export function captureFrame(video: HTMLVideoElement): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = 640; c.height = Math.round((video.videoHeight / video.videoWidth) * 640) || 360;
  c.getContext("2d")!.drawImage(video, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.8));
}

export function safeKey(name: string) {
  return name.normalize("NFKD").replace(/[^\w.-]+/g, "_").toLowerCase();
}

export type PlayKind = "clip" | "video";
export type PlayEvent = { item_kind: PlayKind; item_id: string; played_at: string };
export type PopularItem = { kind: PlayKind; ref_id: string; plays: number };

/** Record that a clip or powerhour started playing. Never blocks playback. */
export async function logPlay(kind: PlayKind, id: string): Promise<void> {
  const { error } = await supabase.from("play_events").insert({ item_kind: kind, item_id: id });
  if (error) console.warn("Kunde inte logga uppspelning:", error.message);
}

/** Most played clips and powerhours during the last windowDays, across all users. */
export const popularQuery = (windowDays = 14) =>
  queryOptions({
    queryKey: ["popular", windowDays],
    queryFn: async (): Promise<PopularItem[]> => {
      const { data, error } = await supabase.rpc("popular_items", { window_days: windowDays, max_rows: 80 });
      if (error) throw error;
      return (data ?? []).map((d) => ({
        kind: d.kind === "video" ? "video" : "clip",
        ref_id: d.ref_id,
        plays: Number(d.plays),
      }));
    },
    staleTime: 60_000,
  });

/** What the current user has played, newest first. */
export const recentPlaysQuery = (userId: string | undefined) =>
  queryOptions({
    queryKey: ["recent-plays", userId],
    enabled: !!userId,
    queryFn: async (): Promise<PlayEvent[]> => {
      const { data, error } = await supabase
        .from("play_events")
        .select("item_kind,item_id,played_at")
        .eq("user_id", userId!)
        .order("played_at", { ascending: false })
        .limit(120);
      if (error) throw error;
      return (data ?? []).map((d) => ({
        item_kind: d.item_kind === "video" ? "video" : "clip",
        item_id: d.item_id,
        played_at: d.played_at,
      }));
    },
    staleTime: 30_000,
  });

/**
 * Upload a video in chunks over the resumable (TUS) endpoint. Each chunk is its own
 * request, so large files survive proxy timeouts and short connection drops.
 */
export async function uploadVideo(path: string, file: File): Promise<void> {
  const { Upload } = await import("tus-js-client");
  const url: string = import.meta.env["VITE_SUPABASE_URL"];
  const apikey: string = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: `${url.replace(/\/+$/, "")}/storage/v1/upload/resumable`,
      chunkSize: 6 * 1024 * 1024, // Supabase Storage requires exactly 6 MB chunks
      retryDelays: [0, 3000, 5000, 10000, 20000],
      uploadDataDuringCreation: true,
      storeFingerprintForResuming: false,
      headers: { apikey },
      metadata: { bucketName: BUCKET, objectName: path, contentType: file.type || "video/mp4" },
      // Read the session per request: a long upload can outlive the access token.
      onBeforeRequest: async (req) => {
        const { data } = await supabase.auth.getSession();
        if (data.session) req.setHeader("Authorization", `Bearer ${data.session.access_token}`);
      },
      onError: reject,
      onSuccess: () => resolve(),
    });
    upload.start();
  });
}
