import type { Material } from "./types";

export interface MaterialFolder {
  id: string;
  name: string;
  createdAt: string;
}

export interface ClassFolderState {
  folders: MaterialFolder[];
  /** Maps materialId -> folderId. Materials absent from this map are unorganized. */
  assignments: Record<string, string>;
}

export const EMPTY_FOLDER_STATE: ClassFolderState = {
  folders: [],
  assignments: {},
};

export interface FolderMutationResult {
  state: ClassFolderState;
  error?: string;
  folder?: MaterialFolder;
}

export function folderStorageKey(studentId: string, courseId: string): string {
  return `tmcc-student-material-folders:${studentId}:${courseId}`;
}

export function readFolderState(storage: Pick<Storage, "getItem"> | undefined, key: string): ClassFolderState {
  if (!storage) return EMPTY_FOLDER_STATE;
  try {
    const raw = storage.getItem(key);
    if (!raw) return EMPTY_FOLDER_STATE;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return EMPTY_FOLDER_STATE;
    const candidate = parsed as Partial<ClassFolderState>;
    const folders = Array.isArray(candidate.folders)
      ? candidate.folders.filter(
          (item): item is MaterialFolder =>
            Boolean(item && typeof item === "object" && typeof item.id === "string" && typeof item.name === "string"),
        )
      : [];
    const folderIds = new Set(folders.map((folder) => folder.id));
    const assignments: Record<string, string> = {};
    if (candidate.assignments && typeof candidate.assignments === "object") {
      for (const [materialId, folderId] of Object.entries(candidate.assignments)) {
        if (typeof folderId === "string" && folderIds.has(folderId)) {
          assignments[materialId] = folderId;
        }
      }
    }
    return { folders, assignments };
  } catch {
    return EMPTY_FOLDER_STATE;
  }
}

export function writeFolderState(storage: Pick<Storage, "setItem"> | undefined, key: string, state: ClassFolderState): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(state));
  } catch {
    // Private mode or full storage: keep changes in memory for this visit.
  }
}

function validateFolderName(
  folders: readonly MaterialFolder[],
  rawName: string,
  excludeId?: string,
): { name: string } | { error: string } {
  const name = rawName.trim();
  if (!name) return { error: "Enter a folder name." };
  if (name.length > 60) return { error: "Keep the folder name under 60 characters." };
  const lower = name.toLowerCase();
  const duplicate = folders.some((folder) => folder.id !== excludeId && folder.name.toLowerCase() === lower);
  if (duplicate) return { error: "A folder with this name already exists." };
  return { name };
}

export function createFolder(state: ClassFolderState, rawName: string, id = `folder-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`): FolderMutationResult {
  const checked = validateFolderName(state.folders, rawName);
  if ("error" in checked) return { state, error: checked.error };
  const folder: MaterialFolder = {
    id,
    name: checked.name,
    createdAt: new Date().toISOString(),
  };
  return {
    state: {
      ...state,
      folders: [...state.folders, folder],
    },
    folder,
  };
}

export function renameFolder(state: ClassFolderState, folderId: string, rawName: string): FolderMutationResult {
  const target = state.folders.find((folder) => folder.id === folderId);
  if (!target) return { state, error: "Folder not found." };
  const checked = validateFolderName(state.folders, rawName, folderId);
  if ("error" in checked) return { state, error: checked.error };
  const updated: MaterialFolder = { ...target, name: checked.name };
  return {
    state: {
      ...state,
      folders: state.folders.map((folder) => (folder.id === folderId ? updated : folder)),
    },
    folder: updated,
  };
}

export function deleteFolder(state: ClassFolderState, folderId: string): ClassFolderState {
  const folders = state.folders.filter((folder) => folder.id !== folderId);
  const assignments: Record<string, string> = {};
  for (const [materialId, assignedId] of Object.entries(state.assignments)) {
    if (assignedId !== folderId) assignments[materialId] = assignedId;
  }
  return { folders, assignments };
}

export function moveMaterialToFolder(state: ClassFolderState, materialId: string, folderId: string | null): ClassFolderState {
  if (folderId === null) {
    if (!(materialId in state.assignments)) return state;
    const next = { ...state.assignments };
    delete next[materialId];
    return { ...state, assignments: next };
  }
  if (!state.folders.some((folder) => folder.id === folderId)) return state;
  if (state.assignments[materialId] === folderId) return state;
  return {
    ...state,
    assignments: { ...state.assignments, [materialId]: folderId },
  };
}

export function assignMaterialsToFolder(state: ClassFolderState, folderId: string, materialIds: readonly string[]): ClassFolderState {
  if (!state.folders.some((folder) => folder.id === folderId)) return state;
  const next = { ...state.assignments };
  for (const materialId of materialIds) {
    next[materialId] = folderId;
  }
  return { ...state, assignments: next };
}

export function setFolderMaterials(
  state: ClassFolderState,
  folderId: string,
  selectedIds: readonly string[],
): ClassFolderState {
  if (!state.folders.some((folder) => folder.id === folderId)) return state;
  const selected = new Set(selectedIds);
  const next: Record<string, string> = {};
  for (const [materialId, assignedId] of Object.entries(state.assignments)) {
    if (assignedId !== folderId) next[materialId] = assignedId;
  }
  for (const materialId of selected) {
    next[materialId] = folderId;
  }
  return { ...state, assignments: next };
}

export interface FolderGroup {
  folder: MaterialFolder;
  materials: Material[];
}

export function groupMaterialsByFolder(
  state: { folders: readonly MaterialFolder[]; assignments: Record<string, string> },
  materials: readonly Material[],
): { groups: FolderGroup[]; unorganized: Material[] } {
  const byFolder = new Map<string, Material[]>();
  for (const folder of state.folders) {
    byFolder.set(folder.id, []);
  }
  const unorganized: Material[] = [];
  for (const item of materials) {
    const folderId = state.assignments[item.id];
    const bucket = folderId ? byFolder.get(folderId) : undefined;
    if (bucket) bucket.push(item);
    else unorganized.push(item);
  }
  return {
    groups: state.folders.map((folder) => ({ folder, materials: byFolder.get(folder.id) ?? [] })),
    unorganized,
  };
}
