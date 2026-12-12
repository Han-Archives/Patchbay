import { describe, expect, it } from "vitest";
import { youtubeEmbedUrl } from "./canvasEmbeds.js";
import { itemSize } from "./canvasDocument.js";

describe("YouTube cards", () => {
  it.each([
    "https://www.youtube.com/watch?v=M7lc1UVf-VE&si=tracking",
    "https://youtu.be/M7lc1UVf-VE?si=tracking",
    "https://m.youtube.com/watch?v=M7lc1UVf-VE",
    "https://www.youtube.com/shorts/M7lc1UVf-VE",
    "https://www.youtube.com/live/M7lc1UVf-VE",
    "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
  ])("uses the official player immediately for %s", url => {
    expect(youtubeEmbedUrl(url)).toBe("https://www.youtube.com/embed/M7lc1UVf-VE?playsinline=1");
  });
  it("preserves a shared start time and playlist while removing tracking", () => {
    const embed = new URL(youtubeEmbedUrl("https://youtu.be/M7lc1UVf-VE?t=1h2m3s&list=PL_example&si=tracking")!);
    expect(embed.searchParams.get("start")).toBe("3723");
    expect(embed.searchParams.get("list")).toBe("PL_example");
    expect(embed.searchParams.has("si")).toBe(false);
    expect(youtubeEmbedUrl("https://youtube.com/watch?v=M7lc1UVf-VE#t=45")).toContain("start=45");
  });
  it("leaves unsupported and deceptive URLs out of the trusted player", () => {
    for (const url of ["https://youtube.com.evil.example/watch?v=M7lc1UVf-VE", "https://evil.example/youtube.com/watch?v=M7lc1UVf-VE", "javascript:alert(1)", "not a link", "https://youtube.com/watch?v=bad", "https://example.com"]) expect(youtubeEmbedUrl(url)).toBeNull();
  });
  it("gives an existing small video card enough room without changing its stored geometry", () => {
    const card = { id: "video", kind: "link" as const, ref: "https://youtu.be/M7lc1UVf-VE", title: "영상", x: 0, y: 0, width: 300, height: 200 };
    expect(itemSize(card)).toEqual({ width: 320, height: 300 });
    expect(card).toMatchObject({ width: 300, height: 200 });
  });
});
