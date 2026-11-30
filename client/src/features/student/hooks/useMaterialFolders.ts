import { useCallback, useContext, useState } from "react";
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

  const commit = useCallback(
    (next: ClassFolderState) => {
      setEntry({ key, state: next });
      writeFolderState(getStorage(), key, next);
    },
    [key],
  );

  const addFolder = useCallback(
    (name: string): FolderMutationResult => {
      const result = createFolder(state, name);
      if (!result.error) commit(result.state);
      return result;
    },
    [state, commit],
  );

  const rename = useCallback(
    (folderId: string, name: string): FolderMutationResult => {
      const result = renameFolder(state, folderId, name);
      if (!result.error) commit(result.state);
      return result;
    },
    [state, commit],
  );

  const removeFolder = useCallback(
    (folderId: string) => {
      commit(deleteFolder(state, folderId));
    },
    [state, commit],
  );

  const moveMaterial = useCallback(
    (materialId: string, folderId: string | null) => {
      commit(moveMaterialToFolder(state, materialId, folderId));
    },
    [state, commit],
  );

  const addMaterialsToFolder = useCallback(
    (folderId: string, materialIds: readonly string[]) => {
      commit(setFolderMaterials(state, folderId, materialIds));
    },
    [state, commit],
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
