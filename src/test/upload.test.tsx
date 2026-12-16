import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { DraftForm, type Draft } from "@/routes/_authenticated/admin";
import type { Library } from "@/lib/media";
import { supabase } from "@/integrations/supabase/client";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

const lib: Library = {
  categories: [{ id: "m", name: "Mello", slug: "other", sort_order: 0 }, { id: "a", name: "Annat", slug: "other", sort_order: 1 }],
  clips: [], videos: [], bookends: [], clipTags: {},
  tags: [
    { id: "j", category_id: "m", name: "Jour", exclusive_group: null, sort_order: 0 },
    { id: "e", category_id: "m", name: "Eurovision", exclusive_group: null, sort_order: 1 },
  ],
};
function Form({ onSave = vi.fn(), mello = false }: { onSave?: () => void; mello?: boolean }) {
  const [d, setD] = useState<Draft>({ id: "draft", file: new File([], "song.mp4"), previewUrl: "blob:test-video", kind: "clip", category_id: "m", title: "Song", artist: "Artist", year: "2026", priority: 5, placement: "start", position: 0, description: "", duration: 60, thumb: null, thumbUrl: null, tagIds: [], status: "ready" });
  const data = mello ? { ...lib, categories: lib.categories.map((c) => c.id === "m" ? { ...c, slug: "mello" } : c) } : lib;
  return <DraftForm d={d} lib={data} onChange={(p) => setD((old) => ({ ...old, ...p }))} onSave={onSave} />;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
describe("Upload keyboard flow", () => {
  it("selects a Mello song using arrows and Enter directly from search", async () => {
    vi.spyOn(supabase, "rpc").mockResolvedValue({ data: [
      { id: "one", title: "Waterloo", artist: "ABBA", year: 1974, source: "mello" },
      { id: "two", title: "Ring Ring", artist: "ABBA", year: 1973, source: "mello" },
    ], error: null, count: null, status: 200, statusText: "OK", success: true });
    render(<Form mello />);
    const search = screen.getByLabelText("Sök i Mello-listan");
    search.focus(); fireEvent.change(search, { target: { value: "ABBA" } });
    await screen.findByRole("option", { name: /Waterloo/ });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "ArrowUp" });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(screen.getByLabelText("Titel")).toHaveValue("Waterloo");
    expect(screen.getByLabelText("Artist")).toHaveValue("ABBA");
    expect(screen.getByLabelText("År")).toHaveValue("1974");
    expect(search).toHaveFocus();
  });
  it("moves title → artist → year → rating with Enter without saving", () => {
    const save = vi.fn();
    render(<Form onSave={save} />);
    for (const [from, to] of [["Titel", "Artist"], ["Artist", "År"], ["År", "Rating"]] as const) {
      const input = screen.getByLabelText(from);
      input.focus(); fireEvent.keyDown(input, { key: "Enter" });
      expect(screen.getByLabelText(to)).toHaveFocus();
    }
    expect(save).not.toHaveBeenCalled();
  });
  it("moves from rating to tags and supports arrow navigation", () => {
    render(<Form />);
    fireEvent.keyDown(screen.getByLabelText("Rating"), { key: "Enter" });
    expect(screen.getByRole("button", { name: "Jour" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("button", { name: "Jour" }), { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: "Eurovision" })).toHaveFocus();
  });
  it("selects upload tags and clears them when category changes", () => {
    render(<Form />);
    fireEvent.click(screen.getByRole("button", { name: "Jour" }));
    expect(screen.getByRole("button", { name: "Jour" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "a" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "m" } });
    expect(screen.getByRole("button", { name: "Jour" })).toHaveAttribute("aria-pressed", "false");
  });
});