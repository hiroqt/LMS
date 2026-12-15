import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../../test/axe";
import type { SchoolAnnouncement, SchoolAnnouncements as Answer } from "../../api/schoolNews";
import { SchoolAnnouncements } from "./SchoolAnnouncements";

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

// Fictional posts.
const post = (id: number, over: Partial<SchoolAnnouncement> = {}): SchoolAnnouncement =>
  ({ id: `p${id}`, title: `Post ${id}`, message: "Text", audience: "everyone", postedAt: "2026-10-22T13:00:00+08:00", postedByName: "Grace Mendoza", hasAttachments: false, ...over });
const answer = (items: SchoolAnnouncement[], over: Partial<Answer> = {}) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify({ available: true, items, asOf: "2026-10-23T01:00:00Z", isStale: false, ...over }), { status: 200 }));

function show() {
  const client = new QueryClient();
  return render(
    <QueryClientProvider client={client}>
      <SchoolAnnouncements viewer={{ id: "s0", role: "student" }} />
    </QueryClientProvider>,
  );
}

describe("SchoolAnnouncements (D-107)", () => {
  it("shows each post with its author, audience, and a note about files kept in ISMS", async () => {
    answer([post(1, { title: "Foundation Day", audience: "students", hasAttachments: true }), post(2)]);
    const { container } = show();
    const first = (await screen.findByRole("heading", { level: 3, name: "Foundation Day" })).closest("li")!;
    expect(first).toHaveTextContent(/Grace Mendoza · For students · Oct 22, 2026/);
    expect(within(first).getByText("This announcement has files. Open them in ISMS.")).toBeInTheDocument();
    const second = screen.getByRole("heading", { level: 3, name: "Post 2" }).closest("li")!;
    expect(second).not.toHaveTextContent("For students");
    expect(second).not.toHaveTextContent("files");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("renders a post as text, never as markup", async () => {
    answer([post(1, { message: "<img src=x onerror=alert(1)> <b>Bold</b>\nSecond line" })]);
    const { container } = show();
    expect(await screen.findByText(/<b>Bold<\/b>/)).toBeInTheDocument();
    expect(container.querySelector("img, b")).toBeNull();
  });

  it("shows five posts first and the rest on request", async () => {
    answer([1, 2, 3, 4, 5, 6, 7].map((id) => post(id)));
    show();
    const more = await screen.findByRole("button", { name: "Show all 7 school announcements" });
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(5);
    await userEvent.click(more);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(7);
    expect(screen.queryByRole("button", { name: /^Show all/ })).not.toBeInTheDocument();
  });

  it("tells an empty list from an LMS that is not connected", async () => {
    answer([]);
    const { unmount } = show();
    expect(await screen.findByText("No school announcements right now.")).toBeInTheDocument();
    unmount();
    answer([], { available: false, asOf: null });
    show();
    expect(await screen.findByText(/not connected to the school’s announcements/)).toBeInTheDocument();
  });

  it("says when the posts are an earlier copy", async () => {
    answer([post(1)], { isStale: true });
    show();
    expect(await screen.findByText(/ISMS can’t be reached\. This was read Oct 23, 2026/)).toBeInTheDocument();
  });

  it("offers Try again when ISMS cannot be read", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ title: "ISMS sent an unexpected response" }), { status: 502 })));
    show();
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByText(/School announcements could not be loaded/)).toBeInTheDocument();
    answer([post(1)]);
    await userEvent.click(retry);
    expect(await screen.findByRole("heading", { level: 3, name: "Post 1" })).toBeInTheDocument();
  });
});
