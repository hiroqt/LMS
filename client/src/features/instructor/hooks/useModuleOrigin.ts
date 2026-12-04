import { useLocation } from "react-router";
import { instructorPaths } from "../paths";

export interface ModuleOrigin {
  id: string;
  title: string;
}

/** Router state attached when navigating from inside an instructor module page. */
export const moduleOriginState = (module: ModuleOrigin) => ({ fromModule: { id: module.id, title: module.title } });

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
