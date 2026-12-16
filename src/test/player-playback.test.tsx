import { fireEvent, render, screen, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Player } from "@/components/Player";

vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ navigate: vi.fn(), history: { back: vi.fn() } }) }));
vi.mock("@/lib/media", () => ({ formatDuration: (n: number) => String(n), logPlay: vi.fn() }));
vi.mock("@/hooks/usePlaybackBuffer", () => ({ usePlaybackBuffer: () => ({}) }));
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("Player seeking and loading", () => {
  const items = [0, 1, 2].map((i) => ({ key: String(i), title: `Clip ${i}`, url: `https://example.test/${i}.mp4`, duration: 60, kind: "clip" as const }));
  it("retains one media element and resumes after changing clips", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const { container } = render(<Player items={items} />);
    const video = container.querySelector("video");
    fireEvent.click(screen.getByRole("button", { name: "Nästa" }));
    expect(container.querySelector("video")).toBe(video);
    expect(video?.getAttribute("src")).toBe("https://example.test/1.mp4");
    if (!video) throw new Error("Missing video");
    fireEvent.canPlay(video);
    expect(play).toHaveBeenCalledOnce();
  });
  it("does not override the viewer's pause when more data arrives", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { container } = render(<Player items={items} />);
    const video = container.querySelector("video");
    if (!video) throw new Error("Missing video");
    Object.defineProperty(video, "paused", { configurable: true, value: false });
    fireEvent.play(video);
    fireEvent.click(screen.getByRole("button", { name: "Pausa" }));
    fireEvent.canPlay(video);
    expect(pause).toHaveBeenCalledOnce();
    expect(play).not.toHaveBeenCalled();
  });
});