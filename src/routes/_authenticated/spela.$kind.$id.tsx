import { useMemo, useRef } from "react";
import { createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { libraryQuery, signedUrls } from "@/lib/media";
import { autoPlaysNext, pickNext } from "@/lib/upnext";
import { Player, type PlayerItem, type UpNext } from "@/components/Player";

export const Route = createFileRoute("/_authenticated/spela/$kind/$id")({
  head: () => ({
    meta: [
      { title: "Spelar – PowerHour" },
      { name: "description", content: "Spela upp en video." },
      { property: "og:title", content: "Spelar – PowerHour" },
      { property: "og:description", content: "Spela upp en video." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(libraryQuery),
  component: PlayPage,
  notFoundComponent: () => <p className="p-8 text-muted-foreground">Videon finns inte.</p>,
});

const seenThisSession = new Set<string>();

function PlayPage() {
  const { kind, id } = Route.useParams();
  const { data } = useSuspenseQuery(libraryQuery);
  const item = kind === "clip" ? data.clips.find((c) => c.id === id) : data.videos.find((v) => v.id === id);
  if (!item) throw notFound();
  const { data: urls } = useQuery({ queryKey: ["url", item.file_path], queryFn: () => signedUrls([item.file_path]) });
  const url = urls?.[item.file_path];
  const subtitle = "artist" in item ? [item.artist, item.year].filter(Boolean).join(" · ") : item.description ?? undefined;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const upNext = useMemo<UpNext | undefined>(() => {
    seenThisSession.add(item.id);
    if (!autoPlaysNext(kind) || !("category_id" in item)) return undefined;
    const n = pickNext(item, data.clips.filter((c) => c.is_active), seenThisSession);
    if (!n) return undefined;
    return { title: n.title, subtitle: [n.artist, n.year].filter(Boolean).join(" · "), go: () => navigate({ to: "/spela/$kind/$id", params: { kind: "clip", id: n.id } }),
      prefetch: () => {
        let stopped = false;
        const v = document.createElement("video");
        v.preload = "auto"; v.muted = true; v.crossOrigin = "anonymous";
        void qc.fetchQuery({ queryKey: ["url", n.file_path], queryFn: () => signedUrls([n.file_path]) }).then((u) => {
          const src = u[n.file_path];
          if (!stopped && src) { v.src = src; v.load(); }
        }).catch(() => {});
        // Keep the element alive until the next page's player has taken over the cached bytes.
        return () => { stopped = true; v.removeAttribute("src"); v.load(); };
      } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, kind, data]);
  const items: PlayerItem[] = useMemo(() => url ? [{ key: item.id, url, title: item.title, subtitle, duration: Number(item.duration_seconds), kind: "single", logAs: { kind: kind === "video" ? "video" : "clip", id: item.id } }] : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [url, item.id, kind]);

  // Keep the player mounted while the next clip's link loads, so fullscreen isn't dropped.
  const lastItems = useRef<PlayerItem[]>([]);
  if (items.length) lastItems.current = items;
  const shown = items.length ? items : lastItems.current;

  return (
    <main className="mx-auto max-w-[1600px] px-8 py-6">
      {shown.length ? <Player items={shown} heading={kind === "clip" ? "Klipp" : "Powerhour"} upNext={upNext} backTo={kind === "clip" ? "/klipp" : "/bibliotek"} /> : <div className="mx-auto aspect-video w-[min(100%,calc((100vh-8rem)*16/9))] animate-pulse rounded-xl bg-card" />}
    </main>
  );
}
