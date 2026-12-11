import { describe, expect, it } from "vitest";
import { YOUTUBE_LINK_MAX, youtubeEmbedUrl, youtubeId, youtubeWatchUrl } from "./youtube";

// The same cases as the server's YouTubeTests.cs (D-101).
const ID = "Ab3dEf6hIj0";

describe("youtubeId", () => {
  it.each([
    "https://www.youtube.com/watch?v=Ab3dEf6hIj0",
    "https://youtube.com/watch?v=Ab3dEf6hIj0&t=42s",
    "https://m.youtube.com/watch?feature=share&v=Ab3dEf6hIj0",
    "http://www.youtube.com/watch?v=Ab3dEf6hIj0&list=PL123",
    "https://youtu.be/Ab3dEf6hIj0",
    "https://youtu.be/Ab3dEf6hIj0?t=42",
    "  https://YOUTU.BE/Ab3dEf6hIj0  ",
    "https://www.youtube.com/shorts/Ab3dEf6hIj0",
    "https://www.youtube.com/live/Ab3dEf6hIj0?si=x",
    "https://www.youtube.com/embed/Ab3dEf6hIj0",
    "https://www.youtube-nocookie.com/embed/Ab3dEf6hIj0?rel=0",
  ])("reads the video in %s", (link) => {
    expect(youtubeId(link)).toBe(ID);
  });

  it.each([
    null,
    undefined,
    "",
    "Ab3dEf6hIj0",
    "youtube.com/watch?v=Ab3dEf6hIj0",
    "https://vimeo.com/123456",
    "https://example.com/watch?v=Ab3dEf6hIj0",
    "https://youtube.com.example.com/watch?v=Ab3dEf6hIj0",
    "https://www.youtube.com/playlist?list=PL123",
    "https://www.youtube.com/watch?list=PL123",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/watch?v=Ab3dEf6hIj0x",
    "https://www.youtube.com/watch?v=Ab3dEf6h%22j0",
    "https://www.youtube.com/@channel",
    // A playlist and a channel's live stream, though each name is 11 characters like an ID.
    "https://www.youtube.com/embed/videoseries?list=PL123",
    "https://www.youtube-nocookie.com/embed/videoseries?list=PL123",
    "https://www.youtube.com/embed/live_stream?channel=UC123",
    "https://www.youtube.com/watch?v=Ab3dEf6hIj0%0A",
    "https://youtu.be/Ab3dEf6hIj0/extra",
    "https://www.youtube.com:8443/watch?v=Ab3dEf6hIj0",
    "https://user@www.youtube.com/watch?v=Ab3dEf6hIj0",
    "javascript:alert(1)//youtu.be/Ab3dEf6hIj0",
    "ftp://youtu.be/Ab3dEf6hIj0",
  ])("refuses %s", (link) => {
    expect(youtubeId(link)).toBeNull();
  });

  it("refuses a link longer than the limit before reading it", () => {
    expect(youtubeId(`https://youtu.be/${ID}?pad=${"a".repeat(YOUTUBE_LINK_MAX)}`)).toBeNull();
  });
});

describe("YouTube addresses", () => {
  it("builds the watch page and the no-cookie player from the ID", () => {
    expect(youtubeWatchUrl(ID)).toBe("https://www.youtube.com/watch?v=Ab3dEf6hIj0");
    expect(youtubeEmbedUrl(ID)).toBe("https://www.youtube-nocookie.com/embed/Ab3dEf6hIj0?autoplay=1&rel=0");
  });
});
