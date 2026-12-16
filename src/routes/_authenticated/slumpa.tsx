import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Shuffle } from "lucide-react";
import { toast } from "sonner";
import { libraryQuery, signedUrls, formatDuration } from "@/lib/media";
import { buildPlaylist, toggleTag, type PlaylistTag } from "@/lib/playlist";
import { Player, type PlayerItem } from "@/components/Player";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/slumpa")({
  head: () => ({
    meta: [
      { title: "Slumpa powerhour – PowerHour" },
      { name: "description", content: "Blanda ihop en egen powerhour av låtklipp." },
      { property: "og:title", content: "Slumpa powerhour – PowerHour" },
      { property: "og:description", content: "Blanda ihop en egen powerhour av låtklipp." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(libraryQuery),
  component: ShufflePage,
});

function ShufflePage() {
  const { data } = useSuspenseQuery(libraryQuery);
  // Äldre cachat bibliotek kan sakna taggar – normalisera alltid.
  const tags = data.tags ?? [];
  const clipTags = data.clipTags ?? {};
  const [cats, setCats] = useState<string[]>(() => data.categories.slice(0, 1).map((c) => c.id));
  const [minutes, setMinutes] = useState(60);
  const [trueRandom, setTrueRandom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<PlayerItem[] | null>(null);
  const [selTags, setSelTags] = useState<string[]>(() => defaultTags(tags));
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LAST_TAGS) ?? "null");
      if (Array.isArray(saved)) setSelTags(saved.filter((id) => tags.some((t) => t.id === id)));
    } catch { /* ignore */ }
  }, [tags]);

  const available = (id: string) => data.clips.filter((c) => c.is_active && c.category_id === id).length;

  const generate = async () => {
    if (!cats.length) { toast.error("Välj minst en kategori"); return; }
    setBusy(true);
    try {
      const pl = buildPlaylist(data.clips, data.bookends, { categoryIds: cats, targetSeconds: minutes * 60, maxTracks: 0, trueRandom, tags: tags, selectedTagIds: selTags, clipTags: clipTags });
      localStorage.setItem(LAST_TAGS, JSON.stringify(selTags));
      if (!pl.entries.some((e) => e.kind === "clip")) { toast.error("Inga klipp i valda kategorier"); return; }
      const paths = pl.entries.map((e) => (e.kind === "clip" ? e.clip.file_path : e.bookend.file_path));
      const [urls] = await Promise.all([signedUrls(paths), new Promise((r) => setTimeout(r, 1200))]);
      setItems(pl.entries.map((e, i) => e.kind === "clip"
        ? { key: `${i}-${e.clip.id}`, url: urls[e.clip.file_path] ?? "", title: e.clip.title, subtitle: [e.clip.artist, e.clip.year].filter(Boolean).join(" · "), duration: Number(e.clip.duration_seconds), kind: "clip", logAs: { kind: "clip", id: e.clip.id } }
        : { key: `${i}-${e.bookend.id}`, url: urls[e.bookend.file_path] ?? "", title: e.bookend.title || (e.kind === "start" ? "Intro" : "Outro"), duration: Number(e.bookend.duration_seconds), kind: e.kind }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kunde inte skapa listan");
    } finally { setBusy(false); }
  };

  if (items) {
    return (
      <main className="mx-auto max-w-[1600px] px-8 py-6">
        <Player items={items} heading="Slumpad powerhour" onBack={() => setItems(null)} />
        <button onClick={() => setItems(null)} className="mt-4 text-sm text-muted-foreground hover:text-foreground">← Ändra inställningar</button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-8 py-12">
      {busy && <ShuffleAnimation />}
      <h1 className="text-4xl font-extrabold">Slumpa en powerhour</h1>
      <p className="mt-2 text-muted-foreground">Välj kategorier och längd. Start och slut tas från kategorin, eller slumpas fram om du väljer flera.</p>

      <section className="mt-10">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Kategorier</h2>
        <div className="flex flex-wrap gap-2">
          {data.categories.map((c) => {
            const on = cats.includes(c.id);
            return (
              <button key={c.id} onClick={() => setCats(on ? cats.filter((x) => x !== c.id) : [...cats, c.id])}
                className={cn("rounded-full border px-4 py-2 text-sm transition-colors", on ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                {c.name} <span className="ml-1 text-xs opacity-70">{available(c.id)}</span>
              </button>
            );
          })}
        </div>
      </section>

      {tags.some((t) => cats.includes(t.category_id)) && (
        <section className="mt-8">
          <h2 className="mb-1 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Taggar</h2>
          <p className="mb-3 text-xs text-muted-foreground">Bara klipp med minst en vald tagg kommer med. Förvalt med dina senaste val.</p>
          {data.categories.filter((c) => cats.includes(c.id) && tags.some((t) => t.category_id === c.id)).map((c) => (
            <div key={c.id} className="mb-3 flex flex-wrap items-center gap-2">
              <span className="mr-1 text-xs text-muted-foreground">{c.name}</span>
              {tags.filter((t) => t.category_id === c.id).map((t) => {
                const on = selTags.includes(t.id);
                return (
                  <button key={t.id} onClick={() => setSelTags(toggleTag(selTags, t, tags))}
                    title={t.exclusive_group ? "Kan inte kombineras med andra i samma grupp" : undefined}
                    className={cn("rounded-full border px-3 py-1 text-xs transition-colors", on ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                    {t.name}
                  </button>
                );
              })}
            </div>
          ))}
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Längd</h2>
        <div className="rounded-lg border border-border bg-card p-5">
          <div className="flex items-baseline justify-between">
            <span className="font-display text-4xl font-extrabold">{minutes}<span className="ml-1 text-base font-medium text-muted-foreground">min</span></span>
            <div className="flex gap-2">
              {[30, 60, 90, 120].map((m) => (
                <button key={m} onClick={() => setMinutes(m)}
                  className={cn("rounded-full border px-3 py-1 text-xs transition-colors", minutes === m ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                  {m} min
                </button>
              ))}
            </div>
          </div>
          <input type="range" aria-label="Längd i minuter" className="mt-5 w-full accent-primary" min={5} max={180} step={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
          <div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>5 min</span><span>3 h</span></div>
        </div>
        <label className="mt-6 flex items-center justify-between rounded-lg border border-border bg-card p-4">
          <span><span className="block text-sm font-medium">Äkta slump</span><span className="text-xs text-muted-foreground">Ignorera klippens rating</span></span>
          <Switch checked={trueRandom} onCheckedChange={setTrueRandom} />
        </label>
      </section>

      <button onClick={generate} disabled={busy} className="mt-10 inline-flex items-center gap-2 rounded-full bg-primary px-8 py-3 font-semibold text-primary-foreground hover:bg-primary-glow disabled:opacity-60">
        <Shuffle className="h-4 w-4" /> Skapa ca {formatDuration(minutes * 60)}
      </button>
    </main>
  );
}

const LAST_TAGS = "ph-last-tags";

/** First time: every tag, but only the first of each exclusive group. */
function defaultTags(tags: PlaylistTag[]): string[] {
  return tags.reduce<string[]>((sel, t) => (t.exclusive_group && sel.some((id) => tags.find((x) => x.id === id)?.exclusive_group === t.exclusive_group && tags.find((x) => x.id === id)?.category_id === t.category_id) ? sel : [...sel, t.id]), []);
}

function ShuffleAnimation() {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/95 backdrop-blur">
      <div className="text-center">
        <div className="flex h-24 items-end justify-center gap-2">
          {Array.from({ length: 9 }).map((_, i) => (
            <span key={i} className="animate-shuffle-bar block h-full w-3 rounded-full bg-primary" style={{ animationDelay: `${i * 0.08}s` }} />
          ))}
        </div>
        <p className="mt-6 font-display text-2xl font-bold">Blandar ihop din powerhour…</p>
      </div>
    </div>
  );
}
