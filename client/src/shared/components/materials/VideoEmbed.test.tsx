import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../../test/axe";
import { VideoEmbed } from "./VideoEmbed";

const WATCH = "https://www.youtube.com/watch?v=Ab3dEf6hIj0";

function setOnline(value: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(value);
  act(() => window.dispatchEvent(new Event(value ? "online" : "offline")));
}

afterEach(() => vi.restoreAllMocks());

describe("VideoEmbed (D-101)", () => {
  it("shows a Play card and the YouTube link, and loads no player until Play", async () => {
    const { container } = render(<VideoEmbed url={WATCH} title="Loops, explained" />);
    expect(container.querySelector("iframe")).toBeNull();
    const link = screen.getByRole("link", { name: "Open on YouTube (opens in a new tab)" });
    expect(link).toHaveAttribute("href", WATCH);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(await axeViolations()).toEqual([]);

    await userEvent.click(screen.getByRole("button", { name: "Play video: Loops, explained" }));
    const player = screen.getByTitle("Loops, explained (YouTube video)");
    expect(player.tagName).toBe("IFRAME");
    expect(player).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/Ab3dEf6hIj0?autoplay=1&rel=0");
    expect(player).toHaveFocus();
    // axe can't enter a frame under jsdom; the title above is what it would check.
  });

  it("builds the player from the video ID, not from what was stored", async () => {
    const { container } = render(<VideoEmbed url="https://youtu.be/Ab3dEf6hIj0?t=42&x=%22%3E%3Cscript%3E" title="Loops" />);
    await userEvent.click(screen.getByRole("button", { name: "Play video: Loops" }));
    expect(container.querySelector("iframe")?.getAttribute("src")).toBe("https://www.youtube-nocookie.com/embed/Ab3dEf6hIj0?autoplay=1&rel=0");
  });

  it("starts another video as a Play card when the page keeps this player", async () => {
    // A material page reached from search keeps its components when only the ID in the URL changes.
    const { container, rerender } = render(<VideoEmbed url={WATCH} title="Loops" />);
    await userEvent.click(screen.getByRole("button", { name: "Play video: Loops" }));
    expect(container.querySelector("iframe")).not.toBeNull();
    rerender(<VideoEmbed url="https://youtu.be/Zz9yXw8vUt7" title="Recursion" />);
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("button", { name: "Play video: Recursion" })).toBeVisible();
  });

  it("shows nothing for a link that is not one YouTube video", () => {
    const { container } = render(<VideoEmbed url="https://example.com/watch?v=Ab3dEf6hIj0" title="Loops" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says the video needs a connection while offline", () => {
    render(<VideoEmbed url={WATCH} title="Loops" />);
    setOnline(false);
    expect(screen.getByRole("button", { name: "Play video: Loops" })).toBeDisabled();
    expect(screen.getByText("You’re offline. The video plays once you’re back online.")).toBeVisible();
    setOnline(true);
    expect(screen.getByRole("button", { name: "Play video: Loops" })).toBeEnabled();
    expect(screen.queryByText(/You’re offline/)).toBeNull();
  });
});
