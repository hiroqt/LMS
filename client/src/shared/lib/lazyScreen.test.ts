import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadPart } from "./lazyScreen";

const failed = () => Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
const reload = vi.fn();
let isOnline = true;

beforeEach(() => {
  isOnline = true;
  sessionStorage.clear();
  reload.mockReset();
  vi.useFakeTimers();
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => isOnline);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("loadPart (L-147)", () => {
  it("tries a cut-off load again without reloading", async () => {
    const load = vi.fn<() => Promise<string>>().mockImplementationOnce(failed).mockResolvedValue("page");
    const result = loadPart(load, reload);
    await vi.advanceTimersByTimeAsync(300);
    expect(await result).toBe("page");
    expect(reload).not.toHaveBeenCalled();
  });

  it("offline, waits for the connection instead of reloading", async () => {
    isOnline = false;
    const load = vi.fn<() => Promise<string>>().mockImplementationOnce(failed).mockResolvedValue("page");
    const result = loadPart(load, reload);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(load).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    isOnline = true;
    window.dispatchEvent(new Event("online"));
    expect(await result).toBe("page");
  });

  it("reloads once when a deploy removed the file, then reports the error", async () => {
    const load = vi.fn<() => Promise<string>>().mockImplementation(failed);
    void loadPart(load, reload);
    await vi.advanceTimersByTimeAsync(300);
    expect(reload).toHaveBeenCalledTimes(1);

    const second = expect(loadPart(load, reload)).rejects.toThrow("Failed to fetch");
    await vi.advanceTimersByTimeAsync(300);
    await second;
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
