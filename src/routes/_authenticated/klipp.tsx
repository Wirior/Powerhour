import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { libraryQuery, thumbsQuery } from "@/lib/media";
import { MediaCard } from "@/components/MediaCard";

export const Route = createFileRoute("/_authenticated/klipp")({
  head: () => ({
    meta: [
      { title: "Bibliotek – PowerHour" },
      { name: "description", content: "Bläddra och filtrera hela klippbiblioteket efter kategori, år och artist." },
      { property: "og:title", content: "Bibliotek – PowerHour" },
      { property: "og:description", content: "Bläddra och filtrera hela klippbiblioteket efter kategori, år och artist." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): { kategori?: string; q?: string; taggar?: string } => ({
    ...(typeof s["kategori"] === "string" ? { kategori: s["kategori"] } : {}),
    ...(typeof s["q"] === "string" ? { q: s["q"] } : {}),
    ...(typeof s["taggar"] === "string" ? { taggar: s["taggar"] } : {}),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(libraryQuery),
  component: BrowsePage,
});

const sel = "h-10 rounded-md border border-border bg-card px-3 text-sm outline-none focus:border-primary";

function BrowsePage() {
  const { data } = useSuspenseQuery(libraryQuery);
    const search = Route.useSearch();
  const [cat, setCat] = useState(search.kategori ?? "all");
  const [decade, setDecade] = useState("all");
  const [sort, setSort] = useState("year-desc");
  const [q, setQ] = useState(search.q ?? "");
  const [tagIds, setTagIds] = useState<string[]>(search.taggar ? search.taggar.split(",") : []);
  // Follow new links from the library or the top-bar search while already on this page.
  useEffect(() => {
    setCat(search.kategori ?? "all");
    setQ(search.q ?? "");
    setTagIds(search.taggar ? search.taggar.split(",") : []);
  }, [search.kategori, search.q, search.taggar]);

  const decades = useMemo(() => [...new Set(data.clips.map((c) => c.year).filter((y): y is number => !!y).map((y) => Math.floor(y / 10) * 10))].sort((a, b) => b - a), [data]);
  const catName = useMemo(() => Object.fromEntries(data.categories.map((c) => [c.id, c.name])), [data]);
  const tagName = useMemo(() => Object.fromEntries((data.tags ?? []).map((t) => [t.id, t.name])), [data]);
  const clipTags = data.clipTags ?? {};

  // Tags shown as chips: the chosen category's tags, or all tags when viewing all categories.
  const visibleTags = useMemo(() => (cat === "all" ? (data.tags ?? []) : (data.tags ?? []).filter((t) => t.category_id === cat)), [data, cat]);

  const onCatChange = (v: string) => {
    setCat(v);
    // Drop selected tags that don't belong to the newly chosen category.
    if (v !== "all") setTagIds((prev) => prev.filter((id) => (data.tags ?? []).some((t) => t.id === id && t.category_id === v)));
  };
  const toggleTag = (id: string) => setTagIds((prev) => (prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]));

  const needle = q.trim().toLowerCase();
  const list = data.clips
    .filter((c) => c.is_active)
    .filter((c) => cat === "all" || c.category_id === cat)
    .filter((c) => decade === "all" || (c.year != null && Math.floor(c.year / 10) * 10 === Number(decade)))
    .filter((c) => tagIds.length === 0 || (clipTags[c.id] ?? []).some((t) => tagIds.includes(t)))
    .filter((c) => !needle || [c.title, c.artist, c.year, ...(clipTags[c.id] ?? []).map((t) => tagName[t])].some((x) => String(x ?? "").toLowerCase().includes(needle)))
    .sort((a, b) => {
      switch (sort) {
        case "year-asc": return (a.year ?? 0) - (b.year ?? 0);
        case "title": return a.title.localeCompare(b.title, "sv");
        case "artist": return (a.artist ?? "").localeCompare(b.artist ?? "", "sv");
        case "added": return b.created_at.localeCompare(a.created_at);
        default: return (b.year ?? 0) - (a.year ?? 0);
      }
    });

  const thumbPaths = useMemo(() => data.clips.map((c) => c.thumbnail_path).filter((p): p is string => !!p), [data]);
  const { data: thumbs = {} } = useQuery(thumbsQuery(thumbPaths));

  return (
    <main className="mx-auto max-w-[1600px] px-8 py-8">
      <h1 className="text-3xl font-extrabold">Bibliotek</h1>
      <p className="mt-1 text-sm text-muted-foreground">{list.length} av {data.clips.filter((c) => c.is_active).length} klipp</p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="flex h-10 min-w-0 flex-1 basis-64 items-center gap-2 rounded-md border border-border bg-card px-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sök titel, artist, år eller tagg" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
        </div>
        <select aria-label="Kategori" value={cat} onChange={(e) => onCatChange(e.target.value)} className={sel}>
          <option value="all">Alla kategorier</option>
          {data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="Årtionde" value={decade} onChange={(e) => setDecade(e.target.value)} className={sel}>
          <option value="all">Alla år</option>
          {decades.map((d) => <option key={d} value={d}>{d}-talet</option>)}
        </select>
        <select aria-label="Sortera" value={sort} onChange={(e) => setSort(e.target.value)} className={sel}>
          <option value="year-desc">Nyast först</option>
          <option value="year-asc">Äldst först</option>
          <option value="title">Titel A–Ö</option>
          <option value="artist">Artist A–Ö</option>
          <option value="added">Senast tillagda</option>
        </select>
      </div>

      {visibleTags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {visibleTags.map((t) => {
            const active = tagIds.includes(t.id);
            return (
              <button
                key={t.id}
                onClick={() => toggleTag(t.id)}
                aria-pressed={active}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${active ? "border-primary bg-primary/15 text-primary" : "border-border bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground"}`}
              >
                {t.name}
              </button>
            );
          })}
        </div>
      )}

      {list.length === 0 ? <p className="mt-10 text-muted-foreground">Inga klipp matchar filtret.</p> : (
        <div className="mt-8 grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-5">
          {list.map((c) => (
            <div key={c.id} className="[&>a]:w-full">
              <MediaCard to="clip" id={c.id} title={c.title} meta={[c.artist, c.year, catName[c.category_id]].filter(Boolean).join(" · ")} duration={c.duration_seconds} thumb={c.thumbnail_path ? thumbs[c.thumbnail_path] : undefined} />
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
