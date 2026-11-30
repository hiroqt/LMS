import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useMaterialFolders } from "./useMaterialFolders";

afterEach(() => localStorage.clear());

describe("useMaterialFolders (D-083)", () => {
  it("creating a folder and moving a material into it in one step keeps both", () => {
    const { result } = renderHook(() => useMaterialFolders("biology"));
    act(() => {
      // "New folder & move…": two changes in one handler, before React renders again.
      const created = result.current.addFolder("Midterm review");
      result.current.moveMaterial("m1", created.folder!.id);
    });
    expect(result.current.folders.map((folder) => folder.name)).toEqual(["Midterm review"]);
    expect(result.current.assignments).toEqual({ m1: result.current.folders[0]!.id });

    // And it was saved: a fresh mount reads the same folders.
    const again = renderHook(() => useMaterialFolders("biology"));
    expect(again.result.current.folders.map((folder) => folder.name)).toEqual(["Midterm review"]);
    expect(again.result.current.assignments).toEqual({ m1: again.result.current.folders[0]!.id });
  });

  it("keeps each class's folders apart", () => {
    const { result } = renderHook(({ course }) => useMaterialFolders(course), { initialProps: { course: "biology" } });
    act(() => void result.current.addFolder("Labs"));
    const other = renderHook(() => useMaterialFolders("chemistry"));
    expect(other.result.current.folders).toEqual([]);
  });
});
