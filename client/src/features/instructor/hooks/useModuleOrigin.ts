import { useLocation } from "react-router";
import { instructorPaths } from "../paths";

export interface ModuleOrigin {
  id: string;
  title: string;
}

/** Router state attached when navigating from inside an instructor module page. */
export const moduleOriginState = (module: ModuleOrigin) => ({ fromModule: { id: module.id, title: module.title } });

/** The module a page was opened from, if any: where new content starts (D-096). */
export const originModuleId = (state: unknown): string | undefined => (state as { fromModule?: ModuleOrigin } | null)?.fromModule?.id;

/** Resolves BackLink label and target path, returning to the origin module when opened from one. */
export function useModuleOrigin(classId: string, fallbackLabel: string, fallbackPath: string) {
  const location = useLocation();
  const origin = (location.state as { fromModule?: ModuleOrigin } | null)?.fromModule;
  return {
    backLabel: origin ? `Back to ${origin.title}` : fallbackLabel,
    backPath: origin ? instructorPaths.module(classId, origin.id) : fallbackPath,
    state: location.state,
  };
}
