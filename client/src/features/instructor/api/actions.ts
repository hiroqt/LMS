import type { GradingPeriod } from "../../../shared/lib/officialGrades";
import { useMemo } from "react";
import { isCancelled } from "../../../shared/api/assignments";
import { describeApiError, isApiError, sendJson } from "../../../shared/api/http";
import { removeMaterialFile, replaceMaterialFile, uploadMaterial, type MaterialDto, type MaterialFields } from "../../../shared/api/materials";
import type { UploadOptions } from "../../../shared/api/upload";
import type { Viewer } from "../../../shared/api/viewer";
import { useInstructorSession } from "../hooks/useInstructorSession";
import type { ReviewItem } from "./selectors";
import { useRefreshOverview } from "./store";
import type { GradebookSetting } from "./types";

/*
 * Every Instructor change is an LMS API call (D-032). The server checks who may
 * change what, validates, and writes a metadata-only audit row; on success the
 * overview is refreshed so every screen shows the change.
 */

export interface ActionResult {
  ok: boolean;
  /** A plain-language reason when the change was not saved. */
  message?: string;
  /** The server's field errors, e.g. { title: ["Enter a title."] }. */
  fieldErrors?: Record<string, string[]>;
  /** The person cancelled it (an upload); nothing to report. */
  cancelled?: boolean;
}

export type ContentKind = "material" | "activity" | "exam";

export type MaterialInput = MaterialFields;

export interface ActivityInput {
  moduleId: string;
  title: string;
  instructions: string;
  dueAt: string;
  points: number;
  allowLate: boolean;
  allowResubmission: boolean;
}

export interface AttendanceInput {
  schoolDays: number;
  entries: Array<{ studentId: string; daysPresent: number }>;
  /** The term these days count toward (D-108); left out, the record keeps its own. */
  gradingPeriod?: GradingPeriod;
  /** Only to move a saved record to the other term. */
  recordId?: number;
}

export interface UngradedStudent {
  studentId: string;
  name: string;
}

export interface CloseResult extends ActionResult {
  /** When closing was refused: the students still without a grade. */
  ungraded: UngradedStudent[];
}

/** Reads the `ungraded` member of the close action's 409 problem. */
export function ungradedFrom(problem: Record<string, unknown>): UngradedStudent[] {
  const list = problem.ungraded;
  if (!Array.isArray(list)) return [];
  return list.flatMap((item: unknown) => {
    if (!item || typeof item !== "object") return [];
    const { studentId, name } = item as Record<string, unknown>;
    return typeof studentId === "string" ? [{ studentId, name: typeof name === "string" && name ? name : studentId }] : [];
  });
}

const classPath = (classroomId: string) => `/api/classes/${encodeURIComponent(classroomId)}`;
/** A datetime-local value ("2026-11-30T15:00") as an instant; empty stays empty. */
export const instant = (value: string) => (value ? new Date(value).toISOString() : undefined);

export async function attempt(change: () => Promise<unknown>): Promise<ActionResult> {
  try {
    await change();
    return { ok: true };
  } catch (error) {
    if (isCancelled(error)) return { ok: false, cancelled: true };
    // An upload refused for its file (422 on "file") says why in its own words.
    if (isApiError(error) && error.status === 422 && error.fieldErrors.file?.[0]) return { ok: false, message: error.fieldErrors.file[0], fieldErrors: error.fieldErrors };
    const { title, detail } = describeApiError(error);
    // Validation problems are 400s today; the assessments contract answers 422.
    const invalid = isApiError(error) && (error.status === 400 || error.status === 422);
    // A refusal is the server's own sentence, with nothing to add ("Request to … failed with status 409" explains nothing to an instructor).
    const refusal = isApiError(error) && error.kind === "http" && error.title && !error.detail ? error.title : undefined;
    return { ok: false, message: invalid ? "Check the highlighted fields." : (refusal ?? `${title}${/[.!?]$/.test(title) ? "" : "."} ${detail}`), fieldErrors: isApiError(error) ? error.fieldErrors : undefined };
  }
}

export function useInstructorActions() {
  const { instructorId } = useInstructorSession();
  const refresh = useRefreshOverview();

  return useMemo(() => {
    const viewer: Viewer = { id: instructorId, role: "instructor" };
    const send = <T = unknown>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown) => sendJson<T>(method, path, body, { viewer });
    const run = async (change: () => Promise<unknown>) => {
      const result = await attempt(change);
      // A cancelled upload may have reached the server just before it stopped, so look again.
      if (result.ok || result.cancelled) await refresh();
      return result;
    };

    return {
      /** A material, with its file when one is chosen: then both are saved together, or neither (D-067). */
      createMaterial: (classroomId: string, input: MaterialInput, file?: File, options?: UploadOptions) =>
        run(() =>
          file
            ? uploadMaterial(viewer, classroomId, { ...input, kind: input.kind || "Study guide" }, file, options)
            : send("POST", `${classPath(classroomId)}/materials`, {
                moduleId: Number(input.moduleId),
                title: input.title,
                kind: input.kind || "Study guide",
                description: input.description,
                videoUrl: input.videoUrl || undefined,
              }),
        ),

      /** Sets a material's YouTube video; an empty link removes it (D-101). */
      setMaterialVideo: (classroomId: string, materialId: string, videoUrl: string) =>
        run(() => send("PATCH", `${classPath(classroomId)}/materials/${materialId}`, { videoUrl })),

      /** Adds a file to a material, or replaces its file; the old bytes go once the new file is saved. */
      replaceMaterialFile: (classroomId: string, materialId: string, file: File, options?: UploadOptions) =>
        run(() => replaceMaterialFile(viewer, classroomId, materialId, file, options)),

      removeMaterialFile: (classroomId: string, materialId: string) => run(() => removeMaterialFile(viewer, classroomId, materialId)),

      /** Make preview (D-078): the PDF copy of an Office file that has none. Says whether one could be made. */
      makeMaterialPreview: async (classroomId: string, materialId: string): Promise<ActionResult & { made?: boolean }> => {
        let made = false;
        const result = await run(async () => {
          const saved = await send<MaterialDto>("POST", `${classPath(classroomId)}/materials/${materialId}/file/preview`);
          made = saved?.file?.preview === "ready";
        });
        return result.ok ? { ...result, made } : result;
      },

      createActivity: (classroomId: string, input: ActivityInput) =>
        run(() =>
          send("POST", `${classPath(classroomId)}/coursework`, {
            type: "assignment",
            moduleId: Number(input.moduleId),
            title: input.title,
            category: "Assignment",
            instructions: input.instructions,
            dueAt: instant(input.dueAt),
            maxPoints: input.points || 10,
            allowLate: input.allowLate,
            allowResubmission: input.allowResubmission,
            status: "published",
          }),
        ),

      /** A top-level module, placed after the class's other modules. A class has none until its instructor adds one. */
      createModule: (classroomId: string, title: string) =>
        run(() => send("POST", `${classPath(classroomId)}/modules`, { title })),

      /** A submodule sits one level under a module; the server refuses deeper nesting. */
      createSubmodule: (classroomId: string, parentId: string, title: string) =>
        run(() => send("POST", `${classPath(classroomId)}/modules`, { title, parentModuleId: Number(parentId) })),

      renameModule: (classroomId: string, moduleId: string, title: string) =>
        run(() => send("PATCH", `${classPath(classroomId)}/modules/${moduleId}`, { title })),

      /** One PATCH per changed sort order (see reorderSiblings). Refreshes even after a partial failure. */
      reorderModules: async (classroomId: string, changes: Array<{ id: string; order: number }>) => {
        const result = await attempt(async () => {
          for (const change of changes) await send("PATCH", `${classPath(classroomId)}/modules/${change.id}`, { sortOrder: change.order });
        });
        await refresh();
        return result;
      },

      /** Moves a material, assignment, or assessment to another module or submodule of the class. */
      moveContent: (classroomId: string, item: { kind: ContentKind; id: string }, moduleId: string) =>
        run(() => send("PATCH", `${classPath(classroomId)}/${item.kind === "material" ? "materials" : "coursework"}/${item.id}`, { moduleId: Number(moduleId) })),

      publishAnnouncement: (classroomId: string, input: { title: string; message: string }) =>
        run(() => send("POST", `${classPath(classroomId)}/announcements`, input)),

      /** One announcement to several of the instructor's classes, a copy in each: all of them or none (D-078). */
      publishAnnouncementTo: (classroomIds: string[], input: { title: string; message: string }) =>
        run(() => send("POST", "/api/announcements", { classIds: classroomIds, ...input })),

      setMaterialArchived: (classroomId: string, materialId: string, archived: boolean) =>
        run(() => send("PATCH", `${classPath(classroomId)}/materials/${materialId}`, { status: archived ? "archived" : "active" })),

      deleteMaterial: (classroomId: string, materialId: string) =>
        run(() => send("DELETE", `${classPath(classroomId)}/materials/${materialId}`)),

      /** Assignments: one score. Exams: points for each essay; the server adds up the rest. */
      saveGrade: (item: ReviewItem, score: number, feedback: string, answerPoints?: Record<string, number>) =>
        run(() =>
          send("PUT", `${classPath(item.classroomId)}/coursework/${item.courseworkId}/submissions/${item.id}/grade`,
            item.kind === "activity" ? { points: score, feedback } : { feedback, answerPoints: answerPoints ?? {} }),
        ),

      /** Refused (409) until every student is graded; the refusal names who is left (D-036). */
      closeCoursework: async (classroomId: string, courseworkId: string): Promise<CloseResult> => {
        let ungraded: UngradedStudent[] = [];
        const result = await run(async () => {
          try {
            await send("POST", `${classPath(classroomId)}/coursework/${courseworkId}/close`);
          } catch (error) {
            if (isApiError(error) && error.status === 409) ungraded = ungradedFrom(error.problem);
            throw error;
          }
        });
        return { ...result, ungraded };
      },

      reopenCoursework: (classroomId: string, courseworkId: string) =>
        run(() => send("POST", `${classPath(classroomId)}/coursework/${courseworkId}/reopen`)),

      /** A grade for a student who handed in nothing; corrects it when one is already there. */
      gradeNotHandedIn: (classroomId: string, courseworkId: string, studentId: string, points: number) =>
        run(() => send("PUT", `${classPath(classroomId)}/coursework/${courseworkId}/students/${encodeURIComponent(studentId)}/grade`, { points })),

      /** "Give N to everyone who didn't hand in": never touches handed-in or started work. */
      gradeEveryoneNotHandedIn: async (classroomId: string, courseworkId: string, points: number): Promise<ActionResult & { graded: number; waiting: number }> => {
        let graded = 0;
        // Students skipped because their own last day has not passed (contract §11).
        let waiting = 0;
        const result = await run(async () => {
          const answer = await send<{ graded: number; waiting?: number }>("POST", `${classPath(classroomId)}/coursework/${courseworkId}/grade-missing`, { points });
          graded = answer.graded;
          waiting = answer.waiting ?? 0;
        });
        return { ...result, graded, waiting };
      },

      /** Saved only as a whole; the server requires the two weights to add up to 100. */
      saveGradebook: (classroomId: string, settings: GradebookSetting) =>
        run(() => send("PUT", `${classPath(classroomId)}/gradebook`, settings)),

      /** A whole month in one call. Students left out keep their saved days (D-035). */
      saveAttendance: (classroomId: string, year: number, month: number, input: AttendanceInput) =>
        run(() => send("PUT", `${classPath(classroomId)}/attendance/${year}/${month}`, input)),

      /** The grading period and component of several pieces of work, one after another (D-108). "" clears one. */
      saveGradeSetup: async (classroomId: string, changes: Array<{ id: string; gradingPeriod: string; gradeComponent: string }>) => {
        const result = await attempt(async () => {
          for (const { id, ...body } of changes) await send("PATCH", `${classPath(classroomId)}/coursework/${id}`, body);
        });
        // A refusal part of the way leaves the earlier ones saved, so look again either way.
        await refresh();
        return result;
      },

      /** Character scores of one grading period (D-108). Students left out keep theirs; null removes one. */
      saveCharacterScores: (classroomId: string, period: GradingPeriod, entries: Array<{ studentId: string; score: number | null }>) =>
        run(() => send("PUT", `${classPath(classroomId)}/character/${period}`, { entries })),
    };
  }, [instructorId, refresh]);
}
