import { ExternalLink, Play, WifiOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNetworkStatus } from "../../hooks/useNetworkStatus";
import { youtubeEmbedUrl, youtubeId, youtubeWatchUrl } from "../../lib/youtube";

/**
 * A material's YouTube video (D-101). It starts as a Play card that loads nothing from YouTube;
 * pressing Play loads the no-cookie player, built from the video's ID only, and moves focus into
 * it. "Open on YouTube" stays beside it for a video whose owner blocks embedding.
 */
export function VideoEmbed({ url, title }: { url: string; title: string }) {
  const id = youtubeId(url);
  const { online } = useNetworkStatus();
  // The video Play was pressed for. A material page keeps this component when only the material
  // changes (search, notifications), so another video starts as a Play card, not loading at once.
  const [playingId, setPlayingId] = useState<string | null>(null);
  const playing = id !== null && playingId === id;
  const player = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (playing) player.current?.focus();
  }, [playing]);

  // The server stores only links it could read, so this is an old or hand-edited row.
  if (!id) return null;

  return (
    <div className="flex w-full max-w-2xl flex-col gap-2">
      <div className="aspect-video w-full overflow-hidden rounded-card border border-line bg-surface">
        {playing ? (
          <iframe
            ref={player}
            src={youtubeEmbedUrl(id)}
            title={`${title} (YouTube video)`}
            className="size-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write; web-share"
            allowFullScreen
            // YouTube refuses to play without the page's origin (its error 153).
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
          />
        ) : (
          <button
            type="button"
            disabled={!online}
            // Starts with the words it shows (L-105).
            aria-label={`Play video: ${title}`}
            onClick={() => setPlayingId(id)}
            className="group flex size-full flex-col items-center justify-center gap-3 p-4 text-ink hover:bg-primary-50 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus disabled:cursor-not-allowed disabled:hover:bg-surface"
          >
            <span aria-hidden className="grid size-14 place-items-center rounded-full bg-primary-700 text-white group-disabled:bg-muted">
              {online ? <Play className="size-6 translate-x-0.5" /> : <WifiOff className="size-6" />}
            </span>
            <span className="text-body-lg font-semibold">Play video</span>
          </button>
        )}
      </div>
      {!online && !playing && <p className="m-0 text-body text-ink">You’re offline. The video plays once you’re back online.</p>}
      <a
        href={youtubeWatchUrl(id)}
        target="_blank"
        rel="noopener noreferrer"
        // Flex children lose the space between them in the accessible name, so it is spelled out.
        aria-label="Open on YouTube (opens in a new tab)"
        className="inline-flex min-h-touch items-center gap-2 self-start rounded-control text-body font-semibold text-primary-700 underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-focus"
      >
        Open on YouTube
        <ExternalLink aria-hidden className="size-4" />
      </a>
    </div>
  );
}
