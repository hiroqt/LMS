import { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  createFolder,
  deleteFolder,
  folderStorageKey,
  moveMaterialToFolder,
  readFolderState,
  renameFolder,
  setFolderMaterials,
  writeFolderState,
  type ClassFolderState,
  type FolderMutationResult,
} from "../api/materialFolders";
import { StudentSessionContext } from "../studentContext";

function getStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Manages a student's custom material folders for a single class, persisted per student
 * and class on this device.
 */
export function useMaterialFolders(courseId: string) {
  const studentId = useContext(StudentSessionContext)?.studentId ?? "default";
  const key = folderStorageKey(studentId, courseId);
  const [entry, setEntry] = useState<{ key: string; state: ClassFolderState }>(() => ({
    key,
    state: readFolderState(getStorage(), key),
  }));

  const state = entry.key === key ? entry.state : readFolderState(getStorage(), key);

  // The state the next change starts from. A handler may make two changes before React renders
  // again ("New folder & move…"): the second must see the first, or saving it would drop the new
  // folder (D-083).
  const latest = useRef({ key, state });
  useEffect(() => {
    latest.current = { key, state };
  });
  const current = useCallback(() => (latest.current.key === key ? latest.current.state : readFolderState(getStorage(), key)), [key]);

  const commit = useCallback(
    (next: ClassFolderState) => {
      latest.current = { key, state: next };
      setEntry({ key, state: next });
      writeFolderState(getStorage(), key, next);
    },
    [key],
  );

  const addFolder = useCallback(
    (name: string): FolderMutationResult => {
      const result = createFolder(current(), name);
      if (!result.error) commit(result.state);
      return result;
    },
    [current, commit],
  );

  const rename = useCallback(
    (folderId: string, name: string): FolderMutationResult => {
      const result = renameFolder(current(), folderId, name);
      if (!result.error) commit(result.state);
      return result;
    },
    [current, commit],
  );

  const removeFolder = useCallback(
    (folderId: string) => {
      commit(deleteFolder(current(), folderId));
    },
    [current, commit],
  );

  const moveMaterial = useCallback(
    (materialId: string, folderId: string | null) => {
      commit(moveMaterialToFolder(current(), materialId, folderId));
    },
    [current, commit],
  );

  const addMaterialsToFolder = useCallback(
    (folderId: string, materialIds: readonly string[]) => {
      commit(setFolderMaterials(current(), folderId, materialIds));
    },
    [current, commit],
  );

  return {
    folders: state.folders,
    assignments: state.assignments,
    state,
    addFolder,
    renameFolder: rename,
    deleteFolder: removeFolder,
    moveMaterial,
    addMaterialsToFolder,
  };
}
