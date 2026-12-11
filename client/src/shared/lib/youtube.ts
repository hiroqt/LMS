/**
 * The YouTube links a material takes (D-101). The server's `Content/YouTube.cs` applies the same
 * rule, so the form refuses what the server would.
 */

/** The longest link accepted before it is read. */
export const YOUTUBE_LINK_MAX = 2_000;

export const YOUTUBE_REFUSAL = "Paste a link to one YouTube video.";

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** A playlist's and a channel live stream's embed names, 11 characters like an ID. */
const NOT_VIDEOS = ["videoseries", "live_stream"];

/**
 * The 11-character video ID of a link to one YouTube video, or null. Takes `watch?v=`,
 * `youtu.be/`, `shorts/`, `live/`, `embed/`, and `youtube-nocookie.com/embed/`, over http or https,
 * with or without `www.` or `m.`.
 */
export function youtubeId(link: string | null | undefined): string | null {
  const text = link?.trim();
  if (!text || text.length > YOUTUBE_LINK_MAX) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.port || url.username || url.password) return null;

  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);
  let id: string | null | undefined = null;
  if (host === "youtu.be") id = segments.length === 1 ? segments[0] : null;
  else if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com") {
    if (segments.length === 1 && segments[0] === "watch") id = url.searchParams.get("v");
    else if (segments.length === 2 && ["shorts", "live", "embed"].includes(segments[0]!)) id = segments[1];
  } else if (host === "youtube-nocookie.com" || host === "www.youtube-nocookie.com") {
    if (segments.length === 2 && segments[0] === "embed") id = segments[1];
  }
  return id && VIDEO_ID.test(id) && !NOT_VIDEOS.includes(id) ? id : null;
}

/** The page on YouTube, for "Open on YouTube". */
export const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** The player, from youtube-nocookie.com. Built from the ID only, never from what was pasted. */
export const youtubeEmbedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
