import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../../test/axe";
import type { MaterialFile } from "../../api/materials";
import { MaterialPreview } from "./MaterialPreview";

const viewer = { id: "s0", role: "student" } as const;
const created: string[] = [];
const revoked: string[] = [];

function file(overrides: Partial<MaterialFile>): MaterialFile {
  return { id: 7, name: "guide.pdf", contentType: "application/pdf", type: "pdf", size: 2048, preview: null, ...overrides };
}

function renderPreview(material: MaterialFile, wrapper?: (node: ReactNode) => ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const node = <MaterialPreview viewer={viewer} classId="biology" materialId={3} title="Loops guide" file={material} />;
  return render(<QueryClientProvider client={client}>{wrapper ? wrapper(node) : node}</QueryClientProvider>);
}

beforeEach(() => {
  created.length = 0;
  revoked.length = 0;
  let next = 0;
  vi.stubGlobal("URL", Object.assign(URL, {
    createObjectURL: vi.fn(() => {
      const url = `blob:lms/${++next}`;
      created.push(url);
      return url;
    }),
    revokeObjectURL: vi.fn((url: string) => revoked.push(url)),
  }));
});
afterEach(() => vi.unstubAllGlobals());

const serve = (body: BodyInit, type: string, status = 200) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status, headers: { "Content-Type": type } })));

const card = (name: RegExp) => screen.getByRole("button", { name });
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

describe("MaterialPreview: the file card and its viewer (D-079)", () => {
  it("shows the file as a card with a picture, fetched with the viewer's headers", async () => {
    serve(png, "image/png");
    const { container } = renderPreview(file({ name: "types.png", contentType: "image/png", type: "image" }));
    expect(card(/^types\.png PNG · 2 KB, open in the file viewer$/)).toBeEnabled();
    await waitFor(() => expect(container.querySelector("img")).toHaveAttribute("src", "blob:lms/1"));
    const [url, init] = vi.mocked(fetch).mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:5200/api/classes/biology/materials/3/file");
    expect(init.headers).toMatchObject({ "X-Demo-User-Id": "s0", "X-Demo-Role": "student" });
    expect(await axeViolations()).toEqual([]);
  });

  it("opens full screen with the file's name, Print, Download, a new tab, and zoom; Esc closes it", async () => {
    serve(png, "image/png");
    const user = userEvent.setup();
    renderPreview(file({ name: "types.png", contentType: "image/png", type: "image" }));
    await user.click(card(/^types\.png/));
    const viewerDialog = screen.getByRole("dialog", { name: "types.png" });
    expect(viewerDialog).toHaveAccessibleDescription("PNG · 2 KB");
    expect(await screen.findByRole("img", { name: "Loops guide" })).toBeVisible();
    for (const name of ["Close", "Print", "Download types.png", "Open in a new tab", "Zoom out", "Zoom in"]) expect(screen.getByRole("button", { name })).toBeEnabled();
    expect(screen.getByRole("group", { name: "Zoom" })).toHaveTextContent("Fit");

    await user.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(screen.getByRole("group", { name: "Zoom" })).toHaveTextContent("125%");
    await user.keyboard("+");
    expect(screen.getByRole("group", { name: "Zoom" })).toHaveTextContent("150%");
    await user.keyboard("0");
    expect(screen.getByRole("group", { name: "Zoom" })).toHaveTextContent("Fit");
    await user.keyboard("--");
    expect(screen.getByRole("group", { name: "Zoom" })).toHaveTextContent("50%");
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
    expect(await axeViolations()).toEqual([]);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(card(/^types\.png/)).toHaveFocus();
  });

  it("downloads the original from the viewer", async () => {
    serve(png, "image/png");
    const user = userEvent.setup();
    renderPreview(file({ name: "types.png", contentType: "image/png", type: "image" }));
    await user.click(card(/^types\.png/));
    await user.click(screen.getByRole("button", { name: "Download types.png" }));
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith("/materials/3/file") )).toBe(true));
    await waitFor(() => expect(created.length).toBeGreaterThan(1));
  });

  it("shows text as written in a scrollable region", async () => {
    serve("Trace each program by hand.\n  score = 68", "text/plain");
    const user = userEvent.setup();
    renderPreview(file({ name: "practice.txt", contentType: "text/plain; charset=utf-8", type: "text" }));
    await user.click(card(/^practice\.txt/));
    const region = await screen.findByRole("region", { name: "Text of Loops guide" });
    await waitFor(() => expect(region).toHaveTextContent("Trace each program by hand."));
    expect(region).toHaveAttribute("tabindex", "0");
  });

  it("loads nothing for a file over 5 MB until the viewer opens", async () => {
    serve(png, "image/png");
    const user = userEvent.setup();
    renderPreview(file({ name: "poster.png", contentType: "image/png", type: "image", size: 12 * 1024 * 1024 }));
    expect(card(/^poster\.png PNG · 12 MB/)).toBeEnabled();
    expect(fetch).not.toHaveBeenCalled();
    await user.click(card(/^poster\.png/));
    expect(await screen.findByRole("img", { name: "Loops guide" })).toBeVisible();
  });

  it("pictures an Office file by its PDF copy, and says why there is none", async () => {
    serve("%PDF-1.7", "application/pdf");
    const user = userEvent.setup();
    const { unmount } = renderPreview(file({ name: "deck.pptx", contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", type: "powerpoint", preview: "ready" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    expect((vi.mocked(fetch).mock.calls[0] as unknown as [string])[0]).toBe("http://localhost:5200/api/classes/biology/materials/3/preview");
    unmount();

    renderPreview(file({ name: "deck.pptx", contentType: "application/vnd.openxmlformats-officedocument.presentationml.presentation", type: "powerpoint", preview: "off" }));
    expect(card(/^deck\.pptx PowerPoint · 2 KB · No preview/)).toBeEnabled();
    await user.click(card(/^deck\.pptx/));
    expect(screen.getByText("Previews of Word, PowerPoint, and Excel files are turned off on this server.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Download" })).toBeEnabled();
    expect(fetch).toHaveBeenCalledOnce(); // only the earlier card's picture
  });

  it("offers to try again when the file doesn't load", async () => {
    serve(JSON.stringify({ title: "File not found" }), "application/problem+json", 404);
    const user = userEvent.setup();
    renderPreview(file({}));
    await user.click(card(/^guide\.pdf/));
    expect(await screen.findByText("The file didn’t load.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });

  it("releases the blob URLs when the card goes away", async () => {
    serve(png, "image/png");
    const { container, unmount } = renderPreview(file({ name: "types.png", contentType: "image/png", type: "image" }));
    await waitFor(() => expect(container.querySelector("img")).not.toBeNull());
    unmount();
    expect(revoked).toEqual(created);
    expect(created.length).toBeGreaterThan(0);
  });
});
