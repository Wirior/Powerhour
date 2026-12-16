import { Link } from "@tanstack/react-router";
import { Film, Play } from "lucide-react";
import { formatDuration } from "@/lib/media";

type Props = {
  to: "clip" | "video";
  id: string;
  title: string;
  meta?: string | undefined;
  duration: number;
  thumb?: string | undefined;
};

export function MediaCard({ to, id, title, meta, duration, thumb }: Props) {
  return (
    <Link to="/spela/$kind/$id" params={{ kind: to, id }}
      className="group/card relative block w-72 shrink-0 overflow-hidden rounded-lg bg-card transition-all duration-300 hover:-translate-y-1 hover:shadow-glow focus-visible:shadow-glow focus-visible:outline-none">
      <div className="relative aspect-video bg-muted">
        {thumb ? <img src={thumb} alt="" loading="lazy" className="h-full w-full object-cover" /> :
          <div className="grid h-full place-items-center text-muted-foreground"><Film className="h-8 w-8" /></div>}
        <span className="absolute bottom-2 right-2 rounded bg-overlay px-1.5 py-0.5 text-xs font-medium tabular-nums text-foreground">{formatDuration(duration)}</span>
        <div className="absolute inset-0 grid place-items-center bg-overlay opacity-0 transition-opacity group-hover/card:opacity-100">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground"><Play className="ml-0.5 h-5 w-5" /></span>
        </div>
      </div>
      <div className="p-3">
        <p className="truncate text-sm font-semibold">{title}</p>
        {meta && <p className="truncate text-xs text-muted-foreground">{meta}</p>}
      </div>
    </Link>
  );
}

export function Row({ title, children, count }: { title: string; children: React.ReactNode; count?: number }) {
  return (
    <section className="mb-10">
      <h2 className="mb-3 px-8 text-xl font-semibold">{title}{count != null && <span className="ml-2 text-sm font-normal text-muted-foreground">{count}</span>}</h2>
      <div data-row onKeyDown={rowArrows} className="scrollbar-none flex gap-4 overflow-x-auto px-8 pb-4 pt-1">{children}</div>
    </section>
  );
}

/** ←/→ moves focus between cards in a row; ↑/↓ jumps to the same spot in the row above/below. */
function rowArrows(e: React.KeyboardEvent<HTMLDivElement>) {
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(":scope > a, :scope > div > a")];
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault();
    items[Math.max(0, Math.min(items.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)))]?.focus();
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const rows = [...document.querySelectorAll<HTMLElement>("[data-row]")];
    const r = rows.indexOf(e.currentTarget);
    const next = rows[r + (e.key === "ArrowDown" ? 1 : -1)];
    const target = next?.querySelectorAll<HTMLElement>(":scope > a, :scope > div > a");
    if (target?.length) { e.preventDefault(); target[Math.min(i, target.length - 1)]!.focus(); }
  }
}
