import { describe, expect, it } from "vitest";
import {
  createFolder,
  deleteFolder,
  EMPTY_FOLDER_STATE,
  folderStorageKey,
  groupMaterialsByFolder,
  moveMaterialToFolder,
  readFolderState,
  renameFolder,
  setFolderMaterials,
  writeFolderState,
} from "./materialFolders";
import type { Material } from "./types";

const materials: Material[] = [
  {
    id: "m1",
    courseId: "c1",
    moduleId: "mod1",
    title: "Intro Slides",
    kind: "Slides",
    summary: "Week 1 slides",
    added: "Nov 10",
    createdAt: "2026-11-10T08:00:00Z",
    file: null,
  },
  {
    id: "m2",
    courseId: "c1",
    moduleId: "mod1",
    title: "Midterm Study Guide",
    kind: "Study guide",
    summary: "Review sheet",
    added: "Nov 12",
    createdAt: "2026-11-12T08:00:00Z",
    file: null,
  },
  {
    id: "m3",
    courseId: "c1",
    moduleId: "mod2",
    title: "Lab Worksheet",
    kind: "Worksheet",
    summary: "Practice problems",
    added: "Nov 14",
    createdAt: "2026-11-14T08:00:00Z",
    file: null,
  },
];

describe("materialFolders", () => {
  it("creates, renames, and validates folder names", () => {
    const emptyName = createFolder(EMPTY_FOLDER_STATE, "   ");
    expect(emptyName.error).toBe("Enter a folder name.");

    const first = createFolder(EMPTY_FOLDER_STATE, "  Midterm Review  ", "f1");
    expect(first.error).toBeUndefined();
    expect(first.folder?.name).toBe("Midterm Review");

    const duplicate = createFolder(first.state, "midterm review", "f2");
    expect(duplicate.error).toBe("A folder with this name already exists.");

    const second = createFolder(first.state, "Labs", "f2");
    const badRename = renameFolder(second.state, "f2", "MIDTERM REVIEW");
    expect(badRename.error).toBe("A folder with this name already exists.");

    const renamed = renameFolder(second.state, "f2", "Lab Handouts");
    expect(renamed.error).toBeUndefined();
    expect(renamed.state.folders.map((f) => f.name)).toEqual(["Midterm Review", "Lab Handouts"]);
  });

  it("moves materials between folders, bulk-updates a folder, and cleans up on delete", () => {
    let state = createFolder(EMPTY_FOLDER_STATE, "Exam Prep", "f1").state;
    state = createFolder(state, "Lectures", "f2").state;

    state = moveMaterialToFolder(state, "m2", "f1");
    state = moveMaterialToFolder(state, "m1", "f2");

    let grouped = groupMaterialsByFolder(state, materials);
    expect(grouped.groups.map((g) => [g.folder.name, g.materials.map((m) => m.id)])).toEqual([
      ["Exam Prep", ["m2"]],
      ["Lectures", ["m1"]],
    ]);
    expect(grouped.unorganized.map((m) => m.id)).toEqual(["m3"]);

    // Bulk-setting Exam Prep to [m1, m3] moves m1 from Lectures and unassigns m2.
    state = setFolderMaterials(state, "f1", ["m1", "m3"]);
    grouped = groupMaterialsByFolder(state, materials);
    expect(grouped.groups.map((g) => [g.folder.name, g.materials.map((m) => m.id)])).toEqual([
      ["Exam Prep", ["m1", "m3"]],
      ["Lectures", []],
    ]);
    expect(grouped.unorganized.map((m) => m.id)).toEqual(["m2"]);

    // Deleting Exam Prep moves its materials back to unorganized without touching others.
    state = deleteFolder(state, "f1");
    grouped = groupMaterialsByFolder(state, materials);
    expect(grouped.groups.map((g) => g.folder.name)).toEqual(["Lectures"]);
    expect(grouped.unorganized.map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
  });

  it("persists and sanitizes folder state in storage", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    const key = folderStorageKey("stu-1", "cs101");
    let state = createFolder(EMPTY_FOLDER_STATE, "Favorites", "f1").state;
    state = moveMaterialToFolder(state, "m1", "f1");
    writeFolderState(storage, key, state);

    const loaded = readFolderState(storage, key);
    expect(loaded.folders).toHaveLength(1);
    expect(loaded.assignments).toEqual({ m1: "f1" });
  });
});
