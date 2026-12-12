/** Convert supported YouTube links to an official player URL, never a watch page. */
export function youtubeEmbedUrl(raw: string): string | null {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  let id: string | undefined;
  if (host === "youtu.be" || host === "www.youtu.be") id = url.pathname.split("/")[1];
  else if (["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"].includes(host)) {
    if (url.pathname === "/watch") id = url.searchParams.get("v") ?? undefined;
    else if (/^\/(embed|shorts|live)\//.test(url.pathname)) id = url.pathname.split("/")[2];
  } else return null;
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  const embed = new URL(`https://www.youtube.com/embed/${id}`);
  embed.searchParams.set("playsinline", "1");
  const rawStart = url.searchParams.get("start") ?? url.searchParams.get("t") ?? (url.hash.startsWith("#t=") ? url.hash.slice(3) : "");
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(rawStart);
  const start = /^\d+$/.test(rawStart) ? Number(rawStart) : match ? Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0) : 0;
  if (Number.isSafeInteger(start) && start > 0 && start <= 86400) embed.searchParams.set("start", String(start));
  const list = url.searchParams.get("list");
  if (list && /^[A-Za-z0-9_-]{1,100}$/.test(list)) embed.searchParams.set("list", list);
  return embed.toString();
}
