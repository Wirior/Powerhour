import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Film, Search, X } from "lucide-react";
import { formatDuration, libraryQuery } from "@/lib/media";

const MAX_RESULTS = 8;

/** Search in the top bar: live results for clips and powerhours, with tag chips as filters. */
export function HeaderSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { data } = useQuery({ ...libraryQuery, enabled: open });

  // "/" or Ctrl/Cmd+K opens search from anywhere (except while typing in another field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) { e.preventDefault(); setOpen(true); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const tags = data?.tags ?? [];
  const clipTags = data?.clipTags ?? {};
  const tagName = useMemo(() => Object.fromEntries(tags.map((t) => [t.id, t.name])), [tags]);
  const catName = useMemo(() => Object.fromEntries((data?.categories ?? []).map((c) => [c.id, c.name])), [data]);
  const needle = q.trim().toLowerCase();
  const has = (...f: unknown[]) => f.some((x) => String(x ?? "").toLowerCase().includes(needle));

  // Tag hints: tags matching what you type (or all when empty), excluding chosen ones.
  const hintTags = tags.filter((t) => !tagIds.includes(t.id) && (!needle || t.name.toLowerCase().includes(needle))).slice(0, 10);
  const active = needle || tagIds.length > 0;

  const clips = !active ? [] : (data?.clips ?? [])
    .filter((c) => c.is_active)
    .filter((c) => tagIds.length === 0 || (clipTags[c.id] ?? []).some((t) => tagIds.includes(t)))
    .filter((c) => !needle || has(c.title, c.artist, c.year, ...(clipTags[c.id] ?? []).map((t) => tagName[t])));
  const videos = !active || tagIds.length ? [] : (data?.videos ?? []).filter((v) => has(v.title, v.description));

  const close = () => { setOpen(false); setQ(""); setTagIds([]); setHi(-1); };
  type Hit = { kind: "video" | "clip"; id: string };
  const hits: Hit[] = [
    ...videos.slice(0, 4).map((v) => ({ kind: "video" as const, id: v.id })),
    ...clips.slice(0, MAX_RESULTS).map((c) => ({ kind: "clip" as const, id: c.id })),
  ];
  const showAll = clips.length > MAX_RESULTS;
  const total = hits.length + (showAll ? 1 : 0);
  useEffect(() => { setHi(-1); }, [q, tagIds.length]);
  useEffect(() => { box.current?.querySelector(`[data-hit="${hi}"]`)?.scrollIntoView({ block: "nearest" }); }, [hi]);
  const goAll = () => { navigate({ to: "/klipp", search: { ...(q.trim() ? { q: q.trim() } : {}), ...(tagIds.length ? { taggar: tagIds.join(",") } : {}) } }); close(); };
  const choose = (i: number) => {
    const h = hits[i];
    if (h) { navigate({ to: "/spela/$kind/$id", params: h }); close(); }
    else if (showAll && i === hits.length) goAll();
  };
  const onInputKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" && total) { e.preventDefault(); setHi((i) => (i + 1) % total); }
    else if (e.key === "ArrowUp" && total) { e.preventDefault(); setHi((i) => (i <= 0 ? total - 1 : i - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(hi < 0 ? 0 : hi); }
    else if (e.key === "Backspace" && !q && tagIds.length) setTagIds((p) => p.slice(0, -1));
  };
  const rowCls = (i: number) => `flex items-center gap-3 px-4 py-2 outline-none hover:bg-secondary focus-visible:bg-secondary ${hi === i ? "bg-secondary ring-1 ring-inset ring-primary" : ""}`;

  return (
    <div ref={box} className="relative">
      <button aria-label="Sök (/ eller Ctrl+K)" title="Sök (/ eller Ctrl+K)" onClick={() => setOpen((o) => !o)} className="rounded-full p-2 text-muted-foreground hover:bg-secondary hover:text-foreground">
        <Search className="h-4 w-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-11 w-[28rem] overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            {tagIds.map((id) => (
              <button key={id} onClick={() => setTagIds((p) => p.filter((x) => x !== id))} className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
                {tagName[id]} <X className="h-3 w-3" />
              </button>
            ))}
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onInputKey}
              role="combobox"
              aria-expanded={total > 0}
              aria-controls="header-search-results"
              aria-activedescendant={hi >= 0 ? `hit-${hi}` : undefined}
              aria-label="Sök"
              placeholder="Sök titel, artist, år eller tagg  ↑↓ Enter"
              className="h-9 min-w-32 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>

          {hintTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-b border-border px-3 py-2">
              <span className="mr-1 self-center text-xs text-muted-foreground">Taggar</span>
              {hintTags.map((t) => (
                <button key={t.id} onClick={() => { setTagIds((p) => [...p, t.id]); setQ(""); input.current?.focus(); }} className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground outline-none hover:border-primary/50 hover:text-foreground focus-visible:border-primary focus-visible:text-foreground">
                  {t.name}
                </button>
              ))}
            </div>
          )}

          <div id="header-search-results" role="listbox" className="max-h-96 overflow-y-auto py-1">
            {!data && <p className="px-4 py-3 text-sm text-muted-foreground">Laddar…</p>}
            {data && !active && <p className="px-4 py-3 text-sm text-muted-foreground">Skriv för att söka, eller välj en tagg.</p>}
            {data && active && clips.length + videos.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">Inga träffar.</p>}
            {videos.slice(0, 4).map((v, i) => (
              <Link key={v.id} id={`hit-${i}`} data-hit={i} role="option" aria-selected={hi === i} onMouseEnter={() => setHi(i)} to="/spela/$kind/$id" params={{ kind: "video", id: v.id }} onClick={close} className={rowCls(i)}>
                <Film className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{v.title}</span><span className="block text-xs text-muted-foreground">Powerhour</span></span>
                <span className="text-xs tabular-nums text-muted-foreground">{formatDuration(v.duration_seconds)}</span>
              </Link>
            ))}
            {clips.slice(0, MAX_RESULTS).map((c, j) => { const i = Math.min(videos.length, 4) + j; return (
              <Link key={c.id} id={`hit-${i}`} data-hit={i} role="option" aria-selected={hi === i} onMouseEnter={() => setHi(i)} to="/spela/$kind/$id" params={{ kind: "clip", id: c.id }} onClick={close} className={rowCls(i)}>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{[c.artist, c.year, catName[c.category_id]].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="text-xs tabular-nums text-muted-foreground">{formatDuration(c.duration_seconds)}</span>
              </Link>
            ); })}
          </div>
          {showAll && (
            <button id={`hit-${hits.length}`} data-hit={hits.length} onMouseEnter={() => setHi(hits.length)} onClick={goAll} className={`block w-full border-t border-border px-4 py-2.5 text-left text-sm font-semibold text-primary outline-none hover:bg-secondary focus-visible:bg-secondary ${hi === hits.length ? "bg-secondary ring-1 ring-inset ring-primary" : ""}`}>
              Visa alla {clips.length} klipp i biblioteket →
            </button>
          )}
        </div>
      )}
    </div>
  );
}
