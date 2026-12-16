import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { ArrowRight, Play, Shuffle } from "lucide-react";
import { formatDuration, libraryQuery, popularQuery, recentPlaysQuery, thumbsQuery } from "@/lib/media";
import { heroPools, pickHero } from "@/lib/hero";
import { useAuth } from "@/hooks/useAuth";
import { MediaCard, Row } from "@/components/MediaCard";

export const Route = createFileRoute("/_authenticated/bibliotek")({
  head: () => ({
    meta: [
      { title: "Flöde – PowerHour" },
      { name: "description", content: "Powerhours och låtklipp i ett flöde som blandas om varje gång." },
      { property: "og:title", content: "Flöde – PowerHour" },
      { property: "og:description", content: "Powerhours och låtklipp i ett flöde som blandas om varje gång." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(libraryQuery),
  component: LibraryPage,
});

const ROW_LIMIT = 15;

/** Fisher–Yates: returns a new shuffled copy. */
function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function LibraryPage() {
  const { data } = useSuspenseQuery(libraryQuery);
  const { user } = useAuth();

  const { data: popular = [] } = useQuery(popularQuery(14));
  const { data: recent = [] } = useQuery(recentPlaysQuery(user?.id));

  const thumbPaths = useMemo(
    () => [...data.clips, ...data.videos].map((x) => x.thumbnail_path).filter((p): p is string => !!p),
    [data],
  );
  const { data: thumbs = {} } = useQuery(thumbsQuery(thumbPaths));

  // Blickfånget roterar bara mellan powerhours (aldrig klipp), mellan det du spelat nyligen,
  // det som är populärast just nu och de senaste uppladdningarna.
  const hero = useMemo(
    () => pickHero(
      heroPools(
        data.videos,
        recent.filter((r) => r.item_kind === "video").map((r) => r.item_id),
        popular.filter((p) => p.kind === "video").map((p) => p.ref_id),
      ),
    ),
    [data, recent, popular],
  );

  // Blanda ordningen vid varje sidladdning så att flödet inte ser likadant ut varje gång.
  const shuffledVideos = useMemo(() => shuffle([...data.videos]), [data]);
  const shuffledClips = useMemo(() => shuffle([...data.clips]), [data]);
  const clips = shuffledClips.filter((c) => c.is_active);
  const videos = shuffledVideos;
  const empty = data.clips.length === 0 && data.videos.length === 0;

  return (
    <main className="pb-16">
      <section className="relative mx-8 mt-6 overflow-hidden rounded-2xl border border-border bg-card">
        {hero?.item.thumbnail_path && thumbs[hero.item.thumbnail_path] && (
          <img src={thumbs[hero.item.thumbnail_path]} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60" />
        )}
        <div className="absolute inset-0 bg-hero-fade" />
        <div className="relative max-w-2xl p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-primary">{hero ? hero.label : "Välkommen"}</p>
          <h1 className="mt-2 text-4xl font-extrabold">{hero?.item.title ?? "PowerHour-flödet"}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {hero ? `${formatDuration(hero.item.duration_seconds)}${hero.item.description ? " · " + hero.item.description : ""}` : `${data.clips.length} klipp i ${data.categories.length} kategorier`}
          </p>
          <div className="mt-6 flex gap-3">
            {hero && (
              <Link to="/spela/$kind/$id" params={{ kind: "video", id: hero.item.id }} className="inline-flex items-center gap-2 rounded-md bg-foreground px-5 py-2.5 text-sm font-semibold text-background hover:bg-foreground/90">
                <Play className="h-4 w-4" /> Spela
              </Link>
            )}
            <Link to="/slumpa" className="inline-flex items-center gap-2 rounded-md bg-secondary px-5 py-2.5 text-sm font-semibold hover:bg-accent">
              <Shuffle className="h-4 w-4" /> Slumpa powerhour
            </Link>
          </div>
        </div>
      </section>

      <div className="h-8" />

      {empty && <p className="px-8 text-muted-foreground">Flödet är tomt. En admin kan ladda upp videor under Admin.</p>}

      {videos.length > 0 && (
        <Row title="Powerhours" count={videos.length}>
          {videos.map((v) => <MediaCard key={v.id} to="video" id={v.id} title={v.title} meta={v.description ?? undefined} duration={v.duration_seconds} thumb={v.thumbnail_path ? thumbs[v.thumbnail_path] : undefined} />)}
        </Row>
      )}
      {data.categories.map((cat) => {
        const list = clips.filter((c) => c.category_id === cat.id);
        if (!list.length) return null;
        return (
          <Row key={cat.id} title={cat.name} count={list.length}>
            {list.slice(0, ROW_LIMIT).map((c) => <MediaCard key={c.id} to="clip" id={c.id} title={c.title} meta={[c.artist, c.year].filter(Boolean).join(" · ")} duration={c.duration_seconds} thumb={c.thumbnail_path ? thumbs[c.thumbnail_path] : undefined} />)}
            {list.length > ROW_LIMIT && (
              <Link to="/klipp" search={{ kategori: cat.id }} className="grid aspect-video w-72 shrink-0 place-items-center rounded-lg border border-dashed border-border bg-card text-sm font-semibold text-muted-foreground transition-colors hover:border-primary hover:text-primary">
                <span className="inline-flex items-center gap-2">Visa alla {list.length} <ArrowRight className="h-4 w-4" /></span>
              </Link>
            )}
          </Row>
        );
      })}
    </main>
  );
}
