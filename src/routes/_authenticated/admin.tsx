import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Camera, Check, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { BUCKET, captureFrame, formatDuration, guessFromFilename, libraryQuery, probeVideo, safeKey, type Library } from "@/lib/media";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin – PowerHour" },
      { name: "description", content: "Ladda upp och hantera videor." },
      { property: "og:title", content: "Admin – PowerHour" },
      { property: "og:description", content: "Ladda upp och hantera videor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(libraryQuery),
  component: AdminPage,
});

function AdminPage() {
  const { isAdmin, loading } = useAuth();
  const { data } = useSuspenseQuery(libraryQuery);
  if (loading) return null;
  if (!isAdmin) return <p className="p-8 text-muted-foreground">Bara admin har tillgång till den här sidan.</p>;
  // Äldre cachat bibliotek kan sakna taggar – normalisera alltid.
  const lib = { ...data, tags: data.tags ?? [], clipTags: data.clipTags ?? {} };
  return (
    <main className="mx-auto max-w-[1400px] px-8 py-8">
      <h1 className="mb-6 text-3xl font-extrabold">Admin</h1>
      <Tabs defaultValue="upload">
        <TabsList>
          <TabsTrigger value="upload">Ladda upp</TabsTrigger>
          <TabsTrigger value="categories">Kategorier & start/slut</TabsTrigger>
          <TabsTrigger value="content">Innehåll</TabsTrigger>
        </TabsList>
        <TabsContent value="upload" className="mt-6"><UploadWizard lib={lib} /></TabsContent>
        <TabsContent value="categories" className="mt-6"><Categories lib={lib} /></TabsContent>
        <TabsContent value="content" className="mt-6"><Content lib={lib} /></TabsContent>
      </Tabs>
    </main>
  );
}

/* ---------------- Upload wizard ---------------- */

type Kind = "clip" | "video" | "bookend";
export type Draft = {
  id: string; file: File; previewUrl: string;
  kind: Kind; category_id: string; title: string; artist: string; year: string; priority: number;
  placement: "start" | "end"; position: number; description: string;
  duration: number; thumb: Blob | null; thumbUrl: string | null;
  tagIds: string[];
  status: "probing" | "incomplete" | "ready" | "saving" | "saved" | "error";
};

type SongRef = { id: string; year: number | null; artist: string; title: string };

function statusOf(d: Draft): Draft["status"] {
  if (["probing", "saving", "saved", "error"].includes(d.status)) return d.status;
  return d.title.trim() && (d.kind !== "clip" || d.category_id) ? "ready" : "incomplete";
}

function UploadWizard({ lib }: { lib: Library }) {
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [defaultKind, setDefaultKind] = useState<Kind>("clip");
  const [defaultCat, setDefaultCat] = useState(lib.categories[0]?.id ?? "");
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const update = useCallback((id: string, patch: Partial<Draft>) =>
    setDrafts((ds) => ds.map((d) => (d.id === id ? { ...d, ...patch, status: statusOf({ ...d, ...patch }) } : d))), []);

  const addFiles = (files: FileList | File[]) => {
    const list = [...files].filter((f) => f.type.startsWith("video/") || f.name.toLowerCase().endsWith(".mp4"));
    const created: Draft[] = list.map((file) => {
      const g = guessFromFilename(file.name);
      return {
        id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file),
        kind: defaultKind, category_id: defaultCat, title: g.title, artist: g.artist, year: "", priority: 5,
        placement: "start", position: 0, description: "", duration: 0, thumb: null, thumbUrl: null, tagIds: [], status: "probing",
      };
    });
    setDrafts((ds) => [...ds, ...created]);
    const first = created[0];
    if (first) setSel((s) => s ?? first.id);
    for (const d of created) {
      probeVideo(d.file).then(({ duration, thumb }) =>
        setDrafts((ds) => ds.map((x) => (x.id === d.id ? { ...x, duration, thumb, thumbUrl: thumb ? URL.createObjectURL(thumb) : null, status: statusOf({ ...x, status: "incomplete" }) } : x))),
      ).catch(() => update(d.id, { status: "error" }));
    }
  };

  const save = async (d: Draft) => {
    update(d.id, { status: "saving" });
    const uploadedPaths: string[] = [];
    let insertedClipId: string | undefined;
    try {
      const base = `${d.kind}/${crypto.randomUUID()}-${safeKey(d.file.name)}`;
      const up = await supabase.storage.from(BUCKET).upload(base, d.file, { contentType: d.file.type || "video/mp4" });
      if (up.error) throw up.error;
      uploadedPaths.push(base);
      let thumbPath: string | null = null;
      if (d.thumb) {
        thumbPath = base.replace(/\.[^.]+$/, "") + ".jpg";
        const t = await supabase.storage.from(BUCKET).upload(thumbPath, d.thumb, { contentType: "image/jpeg" });
        if (t.error) thumbPath = null;
        else uploadedPaths.push(thumbPath);
      }
      const dur = Math.round(d.duration * 1000) / 1000;
      const res =
        d.kind === "clip"
          ? await supabase.from("clips").insert({ category_id: d.category_id, title: d.title.trim(), artist: d.artist.trim() || null, year: d.year ? Number(d.year) : null, priority: d.priority, duration_seconds: dur, file_path: base, thumbnail_path: thumbPath }).select("id").single()
          : d.kind === "video"
            ? await supabase.from("videos").insert({ title: d.title.trim(), description: d.description.trim() || null, duration_seconds: dur, file_path: base, thumbnail_path: thumbPath })
            : await supabase.from("category_bookends").insert({ category_id: d.category_id, placement: d.placement, position: d.position, title: d.title.trim(), duration_seconds: dur, file_path: base });
      if (res.error) throw res.error;
      if (d.kind === "clip" && res.data && "id" in res.data) {
        insertedClipId = res.data.id;
        const ownTags = lib.tags.filter((t) => t.category_id === d.category_id && d.tagIds.includes(t.id));
        if (ownTags.length) {
          const { error } = await supabase.from("clip_tags").insert(ownTags.map((t) => ({ clip_id: res.data.id, tag_id: t.id })));
          if (error) throw error;
        }
      }
      setDrafts((ds) => ds.map((x) => (x.id === d.id ? { ...x, status: "saved" } : x)));
      await qc.invalidateQueries({ queryKey: ["library"] });
      const next = drafts.find((x) => x.id !== d.id && x.status !== "saved");
      if (next) setSel(next.id);
      toast.success(`Sparade "${d.title}"`);
    } catch (err) {
      // Undo an incomplete clip so retrying does not create duplicates without tags.
      if (insertedClipId) await supabase.from("clips").delete().eq("id", insertedClipId);
      if (uploadedPaths.length) await supabase.storage.from(BUCKET).remove(uploadedPaths);
      setDrafts((ds) => ds.map((x) => (x.id === d.id ? { ...x, status: "incomplete" } : x)));
      toast.error(err instanceof Error ? err.message : "Uppladdningen misslyckades");
    }
  };

  const current = drafts.find((d) => d.id === sel) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <Label>Typ för nya filer</Label>
          <KindPicker value={defaultKind} onChange={setDefaultKind} />
        </div>
        {defaultKind !== "video" && (
          <div>
            <Label>Kategori</Label>
            <CategorySelect lib={lib} value={defaultCat} onChange={setDefaultCat} />
          </div>
        )}
      </div>

      <div
        onClick={(e) => { if (!(e.target instanceof Element) || !e.target.closest("button, input")) fileRef.current?.click(); }}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
        className={cn("flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-10 text-center transition-colors", drag ? "border-primary bg-primary/10" : "border-border hover:border-primary/60")}
      >
        <Upload className="mb-2 h-6 w-6 text-primary" />
        <span className="font-medium">Dra hit mp4-filer eller klicka för att välja</span>
        <span className="text-xs text-muted-foreground">Flera filer går bra. Du fyller i uppgifter för en i taget.</span>
        <Button type="button" variant="secondary" className="mt-3" onClick={(e) => { e.preventDefault(); fileRef.current?.click(); }}>Välj filer</Button>
        <input ref={fileRef} type="file" aria-label="Välj videofiler" accept="video/mp4,video/*" multiple className="hidden" onChange={(e) => e.target.files && addFiles(e.target.files)} />
      </div>

      {drafts.length > 0 && (
        <div className="grid items-start gap-6 lg:sticky lg:top-20 lg:grid-cols-[240px_minmax(0,1fr)]">
          <ul aria-label="Videor att lägga till" className="max-h-64 space-y-1 overflow-y-auto overscroll-contain lg:max-h-[calc(100dvh-7rem)]">
            {drafts.map((d) => (
              <li key={d.id}>
                <Button variant="ghost" aria-pressed={sel === d.id} onClick={() => setSel(d.id)} className={cn("flex w-full justify-start gap-2 px-3 py-2 text-left text-sm", sel === d.id ? "bg-secondary" : "hover:bg-secondary/60")}>
                  <StatusDot s={d.status} />
                  <span className="flex-1 truncate">{d.title || d.file.name}</span>
                </Button>
              </li>
            ))}
          </ul>
          <div className="min-w-0 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain">
            {current && <DraftForm key={current.id} d={current} lib={lib} onChange={(p) => update(current.id, p)} onSave={() => save(current)} />}
          </div>
        </div>
      )}
    </div>
  );
}

function StatusDot({ s }: { s: Draft["status"] }) {
  if (s === "probing" || s === "saving") return <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />;
  if (s === "saved") return <Check className="h-3.5 w-3.5 text-primary" />;
  return <span className={cn("h-2.5 w-2.5 rounded-full", s === "ready" ? "bg-primary" : s === "error" ? "bg-destructive" : "bg-muted-foreground")} />;
}

export function DraftForm({ d, lib, onChange, onSave }: { d: Draft; lib: Library; onChange: (p: Partial<Draft>) => void; onSave: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const artistRef = useRef<HTMLInputElement>(null);
  const yearRef = useRef<HTMLInputElement>(null);
  const ratingRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const tagsRef = useRef<HTMLDivElement>(null);
  const nextOnEnter = (e: React.KeyboardEvent<HTMLInputElement>, target: HTMLElement | null) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    target?.focus();
  };
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SongRef[]>([]);
  const [activeHit, setActiveHit] = useState(-1);
  const [searchOpen, setSearchOpen] = useState(false);
  const resultsRef = useRef<HTMLUListElement>(null);
  const chooseSong = (song: SongRef) => {
    onChange({ title: song.title, artist: song.artist, year: song.year ? String(song.year) : "" });
    setQ(""); setHits([]); setActiveHit(-1); setSearchOpen(false);
  };
  const isMello = lib.categories.find((c) => c.id === d.category_id)?.slug === "mello";

  useEffect(() => {
    let cancelled = false;
    if (q.trim().length < 2) { setHits([]); return undefined; }
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc("search_songs", { q: q.trim() });
      if (!cancelled) { setHits((data as SongRef[]) ?? []); setActiveHit(-1); }
    }, 200);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q]);
  useEffect(() => {
    if (activeHit >= 0) resultsRef.current?.children[activeHit]?.scrollIntoView?.({ block: "nearest" });
  }, [activeHit]);

  const duplicate = useMemo(() => d.kind === "clip" && lib.clips.some((c) =>
    c.title.toLowerCase() === d.title.trim().toLowerCase() &&
    (c.artist ?? "").toLowerCase() === d.artist.trim().toLowerCase() &&
    String(c.year ?? "") === d.year), [d, lib.clips]);

  const locked = d.status === "saving" || d.status === "saved";

  return (
    <div className="grid min-w-0 gap-6 rounded-lg border border-border bg-card p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div>
        <video ref={videoRef} src={d.previewUrl} controls className="aspect-video w-full rounded-lg bg-background" />
        <div className="mt-3 flex items-center gap-3">
          {d.thumbUrl && <img src={d.thumbUrl} alt="Miniatyrbild" className="h-16 rounded" />}
          <Button variant="secondary" size="sm" disabled={locked} onClick={async () => {
            if (!videoRef.current) return;
            const b = await captureFrame(videoRef.current);
            if (b) onChange({ thumb: b, thumbUrl: URL.createObjectURL(b) });
          }}><Camera className="mr-1 h-4 w-4" /> Använd denna bildruta</Button>
          <span className="ml-auto text-sm tabular-nums text-muted-foreground">{d.duration ? formatDuration(d.duration) : "…"}</span>
        </div>
      </div>

      <fieldset disabled={locked} className="space-y-4">
        <div className="flex flex-wrap gap-4">
          <div><Label>Typ</Label><KindPicker value={d.kind} onChange={(kind) => onChange({ kind })} /></div>
          {d.kind !== "video" && <div><Label>Kategori</Label><CategorySelect lib={lib} value={d.category_id} onChange={(category_id) => onChange({ category_id, tagIds: [] })} /></div>}
        </div>

        {d.kind === "clip" && isMello && (
          <div className="relative" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSearchOpen(false); }}>
            <Label htmlFor={`${d.id}-mello-search`}>Sök i Mello-listan</Label>
            <Input id={`${d.id}-mello-search`} role="combobox" aria-autocomplete="list" aria-expanded={searchOpen && hits.length > 0} aria-controls={`${d.id}-mello-results`} aria-activedescendant={searchOpen && activeHit >= 0 ? `${d.id}-mello-hit-${activeHit}` : undefined}
              value={q} onFocus={() => setSearchOpen(true)} onChange={(e) => { setQ(e.target.value); setHits([]); setActiveHit(-1); setSearchOpen(true); }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "Escape") { e.preventDefault(); setSearchOpen(false); setActiveHit(-1); }
                else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hits.length) {
                  e.preventDefault(); setSearchOpen(true);
                  setActiveHit((index) => index < 0 ? (e.key === "ArrowDown" ? 0 : hits.length - 1) : (index + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length);
                } else if (e.key === "Enter" && searchOpen && activeHit >= 0) {
                  e.preventDefault(); const song = hits[activeHit]; if (song) chooseSong(song);
                }
              }} placeholder="t.ex. Waterloo eller ABBA" className="mt-1" />
            {searchOpen && hits.length > 0 && (
              <ul ref={resultsRef} id={`${d.id}-mello-results`} role="listbox" aria-label="Mello-låtar" className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-md border border-border bg-popover shadow-lg">
                {hits.map((h, index) => (
                  <li key={h.id} id={`${d.id}-mello-hit-${index}`} role="option" aria-selected={activeHit === index}>
                    <Button type="button" variant="ghost" tabIndex={-1} className={cn("flex h-auto w-full justify-between gap-2 rounded-none px-3 py-2 text-left text-sm font-normal", activeHit === index && "bg-secondary text-foreground")}
                      onMouseDown={(e) => e.preventDefault()} onClick={() => chooseSong(h)}>
                      <span className="min-w-0 truncate"><b>{h.title}</b> · {h.artist}</span><span className="shrink-0 text-muted-foreground">{h.year}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div><Label htmlFor={`${d.id}-title`}>Titel</Label><Input id={`${d.id}-title`} value={d.title} onChange={(e) => onChange({ title: e.target.value })} onKeyDown={(e) => nextOnEnter(e, d.kind === "clip" ? artistRef.current : saveRef.current)} className="mt-1" /></div>

        {d.kind === "clip" && (
          <div className="grid grid-cols-[1fr_100px_100px] gap-3">
            <div><Label htmlFor={`${d.id}-artist`}>Artist</Label><Input ref={artistRef} id={`${d.id}-artist`} value={d.artist} onChange={(e) => onChange({ artist: e.target.value })} onKeyDown={(e) => nextOnEnter(e, yearRef.current)} className="mt-1" /></div>
            <div><Label htmlFor={`${d.id}-year`}>År</Label><Input ref={yearRef} id={`${d.id}-year`} value={d.year} inputMode="numeric" onChange={(e) => onChange({ year: e.target.value.replace(/\D/g, "").slice(0, 4) })} onKeyDown={(e) => nextOnEnter(e, ratingRef.current)} className="mt-1" /></div>
            <div><Label htmlFor={`${d.id}-rating`}>Rating</Label><Input ref={ratingRef} id={`${d.id}-rating`} type="number" min={0} max={10} value={d.priority} onChange={(e) => onChange({ priority: Number(e.target.value) })} onKeyDown={(e) => nextOnEnter(e, tagsRef.current?.querySelector<HTMLButtonElement>("button") ?? saveRef.current)} className="mt-1" /></div>
          </div>
        )}
        {d.kind === "clip" && (
          <div>
            <Label id={`${d.id}-tags`}>Taggar</Label>
            <div ref={tagsRef} role="group" aria-labelledby={`${d.id}-tags`} className="mt-2 flex flex-wrap gap-2" onKeyDown={(e) => {
              if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
              const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
              const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
              if (index < 0) return;
              e.preventDefault();
              const direction = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
              buttons[(index + direction + buttons.length) % buttons.length]?.focus();
            }}>
              {lib.tags.filter((t) => t.category_id === d.category_id).map((t) => (
                <Button key={t.id} type="button" size="sm" variant={d.tagIds.includes(t.id) ? "default" : "outline"} aria-pressed={d.tagIds.includes(t.id)} onClick={() => onChange({ tagIds: d.tagIds.includes(t.id) ? d.tagIds.filter((id) => id !== t.id) : [...d.tagIds, t.id] })}>{t.name}</Button>
              ))}
            </div>
          </div>
        )}
        {d.kind === "video" && (
          <div><Label>Beskrivning</Label><Input value={d.description} onChange={(e) => onChange({ description: e.target.value })} className="mt-1" /></div>
        )}
        {d.kind === "bookend" && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Placering</Label>
              <div className="mt-1 flex gap-2">
                {(["start", "end"] as const).map((p) => (
                  <button key={p} type="button" onClick={() => onChange({ placement: p })} className={cn("rounded-md border px-3 py-1.5 text-sm", d.placement === p ? "border-primary bg-primary/15" : "border-border")}>{p === "start" ? "Start" : "Slut"}</button>
                ))}
              </div>
            </div>
            <div><Label>Ordning</Label><Input type="number" value={d.position} onChange={(e) => onChange({ position: Number(e.target.value) })} className="mt-1" /></div>
          </div>
        )}

        {duplicate && <p className="flex items-center gap-2 text-sm text-chart-4"><AlertTriangle className="h-4 w-4" /> Ett klipp med samma titel, artist och år finns redan.</p>}

        <Button ref={saveRef} type="button" onClick={onSave} disabled={d.status !== "ready"} className="w-full">
          {d.status === "saving" ? "Laddar upp…" : d.status === "saved" ? "Sparad" : "Spara"}
        </Button>
      </fieldset>
    </div>
  );
}

function KindPicker({ value, onChange }: { value: Kind; onChange: (k: Kind) => void }) {
  const opts: [Kind, string][] = [["clip", "Klipp"], ["video", "Långform"], ["bookend", "Start/slut"]];
  return (
    <div className="mt-1 flex gap-1 rounded-lg bg-secondary p-1">
      {opts.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onChange(k)} className={cn("rounded-md px-3 py-1.5 text-sm", value === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{l}</button>
      ))}
    </div>
  );
}

function CategorySelect({ lib, value, onChange }: { lib: Library; value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="mt-1 h-9 rounded-md border border-input bg-background px-3 text-sm">
      {lib.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}

/* ---------------- Categories ---------------- */

function Categories({ lib }: { lib: Library }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["library"] });

  const add = async () => {
    const n = name.trim(); if (!n) return;
    const slug = safeKey(n).replace(/[._]/g, "-");
    const { error } = await supabase.from("categories").insert({ name: n, slug, sort_order: lib.categories.length });
    if (error) { toast.error(error.message); return; }
    setName(""); refresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex max-w-md gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ny kategori" />
        <Button onClick={add}>Lägg till</Button>
      </div>
      <div className="grid gap-6">
        {lib.categories.map((c) => {
          const bes = lib.bookends.filter((b) => b.category_id === c.id);
          return (
            <section key={c.id} className="border-b border-border pb-8">
              <Input defaultValue={c.name} className="text-lg font-semibold"
                onBlur={async (e) => { if (e.target.value.trim() && e.target.value !== c.name) { await supabase.from("categories").update({ name: e.target.value.trim() }).eq("id", c.id); refresh(); } }} />
              <p className="mt-2 text-xs text-muted-foreground">{lib.clips.filter((x) => x.category_id === c.id).length} klipp</p>
              <TagEditor lib={lib} categoryId={c.id} onChange={refresh} />
              {(["start", "end"] as const).map((p) => (
                <div key={p} className="mt-4">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{p === "start" ? "Start" : "Slut"}</p>
                  {bes.filter((b) => b.placement === p).length === 0 && <p className="text-sm text-muted-foreground">Inga klipp. Ladda upp med typen Start/slut.</p>}
                  {bes.filter((b) => b.placement === p).map((b) => (
                    <div key={b.id} className="flex items-center gap-2 py-1 text-sm">
                      <span className="w-6 text-muted-foreground">{b.position}</span>
                      <span className="flex-1 truncate">{b.title}</span>
                      <span className="tabular-nums text-muted-foreground">{formatDuration(b.duration_seconds)}</span>
                      <button aria-label="Ta bort" onClick={async () => { await supabase.from("category_bookends").delete().eq("id", b.id); await supabase.storage.from(BUCKET).remove([b.file_path]); refresh(); }} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  ))}
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function TagEditor({ lib, categoryId, onChange }: { lib: Library; categoryId: string; onChange: () => void }) {
  const [name, setName] = useState("");
  const tags = lib.tags.filter((t) => t.category_id === categoryId);
  const add = async () => {
    const n = name.trim(); if (!n) return;
    const { error } = await supabase.from("tags").insert({ category_id: categoryId, name: n, sort_order: tags.length });
    if (error) { toast.error(error.message); return; }
    setName(""); onChange();
  };
  return (
    <div className="mt-6">
      <h3 className="mb-4 text-sm font-semibold">Taggar <span className="ml-2 font-normal text-muted-foreground">{tags.length}</span></h3>
      <div className="hidden grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)_2.5rem] gap-6 border-b border-border pb-3 text-xs font-medium text-muted-foreground sm:grid">
        <span>Tagg</span><span>Antal klipp</span><span>Exklusiv grupp</span><span />
      </div>
      <ul className="divide-y divide-border">
        {tags.map((t) => (
          <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-3 py-4 text-sm sm:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)_2.5rem] sm:gap-6">
            <span className="break-words font-medium">{t.name}</span>
            <span className="col-start-1 row-start-2 tabular-nums text-muted-foreground sm:col-auto sm:row-auto">{Object.values(lib.clipTags).filter((ids) => ids.includes(t.id)).length}<span className="sm:hidden"> klipp</span></span>
            <div className="col-start-1 row-start-3 sm:col-auto sm:row-auto">
              <Label htmlFor={`tag-group-${t.id}`} className="mb-2 block text-xs text-muted-foreground sm:hidden">Exklusiv grupp</Label>
              <Input id={`tag-group-${t.id}`} aria-label={`Exklusiv grupp för ${t.name}`} defaultValue={t.exclusive_group ?? ""} placeholder="Ingen grupp" className="h-10 w-full"
                onBlur={async (e) => { const g = e.target.value.trim() || null; if (g !== t.exclusive_group) { await supabase.from("tags").update({ exclusive_group: g }).eq("id", t.id); onChange(); } }} />
            </div>
            <Button variant="ghost" size="icon" aria-label={`Ta bort taggen ${t.name}`} title={`Ta bort taggen ${t.name}`} onClick={async () => { if (!confirm(`Ta bort taggen ${t.name}?`)) return; await supabase.from("tags").delete().eq("id", t.id); onChange(); }} className="col-start-2 row-start-1 text-muted-foreground hover:text-destructive sm:col-auto sm:row-auto"><Trash2 className="h-4 w-4" /></Button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex max-w-lg flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <Label htmlFor={`new-tag-${categoryId}`}>Ny tagg</Label>
          <Input id={`new-tag-${categoryId}`} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="Taggnamn" className="mt-2 h-10" />
        </div>
        <Button variant="secondary" onClick={add}>Lägg till</Button>
      </div>
    </div>
  );
}

function ClipTags({ lib, clipId, categoryId, onChange }: { lib: Library; clipId: string; categoryId: string; onChange: () => void }) {
  const own = lib.clipTags[clipId] ?? [];
  return (
    <div className="flex flex-wrap gap-1">
      {lib.tags.filter((t) => t.category_id === categoryId).map((t) => {
        const on = own.includes(t.id);
        return (
          <button key={t.id} onClick={async () => {
            const { error } = on
              ? await supabase.from("clip_tags").delete().eq("clip_id", clipId).eq("tag_id", t.id)
              : await supabase.from("clip_tags").insert({ clip_id: clipId, tag_id: t.id });
            if (error) toast.error(error.message); else onChange();
          }} className={cn("rounded-full border px-2 py-0.5 text-xs", on ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>{t.name}</button>
        );
      })}
    </div>
  );
}

/* ---------------- Content ---------------- */

function Content({ lib }: { lib: Library }) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["library"] });
  const catName = (id: string) => lib.categories.find((c) => c.id === id)?.name ?? "";

  type SortKey = "title" | "artist" | "year" | "category";
  const [sortKey, setSortKey] = useState<SortKey>("title");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const sortedClips = useMemo(() => {
    const coll = new Intl.Collator("sv", { numeric: true });
    const cmp = (a: Library["clips"][number], b: Library["clips"][number]) => {
      let c = 0;
      if (sortKey === "title") c = coll.compare(a.title, b.title);
      else if (sortKey === "artist") c = coll.compare(a.artist ?? "", b.artist ?? "");
      else if (sortKey === "year") c = (a.year ?? 0) - (b.year ?? 0);
      else c = coll.compare(catName(a.category_id), catName(b.category_id));
      if (c === 0) c = coll.compare(a.title, b.title);
      return c;
    };
    return [...lib.clips].sort((a, b) => {
      // Rader utan år hamnar alltid sist när man sorterar på år
      if (sortKey === "year" && ((a.year == null) !== (b.year == null))) return a.year == null ? 1 : -1;
      const c = cmp(a, b);
      return sortDir === "asc" ? c : -c;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib.clips, lib.categories, sortKey, sortDir]);

  const setSort = (key: SortKey) => {
    if (key === sortKey) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(key); setSortDir("asc"); }
  };

  const SortHeader = ({ k, label, className }: { k: SortKey; label: string; className?: string }) => (
    <th className={className}>
      <button type="button" onClick={() => setSort(k)}
        className={cn("inline-flex items-center gap-1 uppercase hover:text-foreground", sortKey === k ? "text-foreground" : "text-muted-foreground")}>
        {label}
        {sortKey === k && <span aria-hidden>{sortDir === "asc" ? "▲" : "▼"}</span>}
      </button>
    </th>
  );


  const remove = async (table: "clips" | "videos", id: string, paths: (string | null)[]) => {
    if (!confirm("Ta bort permanent?")) return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    await supabase.storage.from(BUCKET).remove(paths.filter((p): p is string => !!p));
    refresh();
  };

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-2 text-lg font-semibold">Långform ({lib.videos.length})</h2>
        <table className="w-full text-sm">
          <tbody>
            {lib.videos.map((v) => (
              <tr key={v.id} className="border-b border-border">
                <td className="py-2">{v.title}</td>
                <td className="tabular-nums text-muted-foreground">{formatDuration(v.duration_seconds)}</td>
                <td className="w-10 text-right"><button aria-label="Ta bort" onClick={() => remove("videos", v.id, [v.file_path, v.thumbnail_path])} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2 className="mb-2 text-lg font-semibold">Klipp ({lib.clips.length})</h2>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr><SortHeader k="title" label="Titel" className="py-2" /><SortHeader k="artist" label="Artist" /><SortHeader k="year" label="År" /><SortHeader k="category" label="Kategori" /><th>Taggar</th><th>Längd</th><th>Rating</th><th>Aktiv</th><th /></tr>
          </thead>
          <tbody>
            {sortedClips.map((c) => (
              <tr key={c.id} className="border-b border-border">
                <td className="py-2">{c.title}</td>
                <td className="text-muted-foreground">{c.artist}</td>
                <td className="text-muted-foreground">{c.year}</td>
                <td className="text-muted-foreground">{catName(c.category_id)}</td>
                <td className="py-1"><ClipTags lib={lib} clipId={c.id} categoryId={c.category_id} onChange={refresh} /></td>
                <td className="tabular-nums text-muted-foreground">{formatDuration(c.duration_seconds)}</td>
                <td><Input type="number" min={0} max={10} defaultValue={c.priority} className="h-8 w-16"
                  onBlur={async (e) => { const v = Number(e.target.value); if (v !== c.priority) { await supabase.from("clips").update({ priority: v }).eq("id", c.id); refresh(); } }} /></td>
                <td><Switch checked={c.is_active} onCheckedChange={async (v) => { await supabase.from("clips").update({ is_active: v }).eq("id", c.id); refresh(); }} /></td>
                <td className="w-10 text-right"><button aria-label="Ta bort" onClick={() => remove("clips", c.id, [c.file_path, c.thumbnail_path])} className="text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
