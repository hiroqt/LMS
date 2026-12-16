import type { GradeComponent, GradingPeriod } from "../../../shared/lib/officialGrades";
import type { CalendarMark } from "../../../shared/lib/calendar";
import type { Activity, Classroom, Exam, ExamSubmission, ActivitySubmission, Material, RoleStore, Subject, User } from "./types";

/*
 * Pure rules for the Instructor UI, carried over from the classic UI
 * (removed at cutover) so counts, queues, and defaults stayed identical (C-012).
 */

export const DEFAULT_GRADEBOOK = { activityWeight: 40, examWeight: 60, passingScore: 60 } as const;

export function activeInstructors(store: RoleStore): User[] {
  return store.users.filter((item) => item.role === "instructor" && item.status === "active");
}

export function classroomsOf(store: RoleStore, instructorId: string | undefined): Classroom[] {
  return store.classrooms.filter((item) => item.status === "active" && item.instructorId === instructorId);
}

/** Year level from the record, or parsed from a section like "BSIT · Year 2 · Section A". */
export function yearOf(room: Classroom): number {
  return Number(room.yearLevel) || Number(room.section.match(/Year\s+(\d+)/i)?.[1]) || 1;
}

export function yearLevels(rooms: Classroom[]): number[] {
  return [...new Set(rooms.map(yearOf))].sort((a, b) => a - b);
}

export function subjectOf(store: RoleStore, room: Classroom | undefined): Subject | undefined {
  return store.subjects.find((item) => item.id === room?.subjectId);
}

/** The course code shown before a class name, e.g. "IT101". */
export function classMark(subject: Subject | undefined): string {
  return subject?.code || "Class";
}

export function currentTermName(store: RoleStore): string {
  const admin = store.systemAdministration;
  // No made-up fallback (D-104): without a term the screens show none.
  return admin?.terms.find((term) => term.id === admin.settings.currentTermId)?.name || "";
}

const moduleIdsOf = (store: RoleStore, roomId: string) => new Set(store.modules.filter((item) => item.classroomId === roomId).map((item) => item.id));
const active = <T extends { status?: string }>(item: T) => item.status !== "inactive";

export interface ClassContent {
  modules: RoleStore["modules"];
  materials: Material[];
  activities: Activity[];
  exams: Exam[];
  announcements: NonNullable<RoleStore["announcements"]>;
  students: User[];
}

export function classContent(store: RoleStore, roomId: string): ClassContent {
  const modules = moduleIdsOf(store, roomId);
  return {
    modules: store.modules.filter((item) => item.classroomId === roomId),
    materials: store.materials.filter((item) => modules.has(item.moduleId) && active(item)),
    activities: store.activities.filter((item) => modules.has(item.moduleId) && active(item)),
    exams: store.exams.filter((item) => item.classroomId === roomId && active(item)),
    announcements: (store.announcements ?? []).filter((item) => item.classroomId === roomId && active(item)),
    students: store.enrollments
      .filter((item) => item.classroomId === roomId && item.status === "active")
      .map((item) => store.users.find((user) => user.id === item.studentId))
      .filter((user): user is User => Boolean(user)),
  };
}

export function enrolledCount(store: RoleStore, roomId: string): number {
  return store.enrollments.filter((item) => item.classroomId === roomId && item.status === "active").length;
}

export interface WorkItem {
  id: string;
  title: string;
  kind: "Assignment" | "Assessment";
  dueAt?: string;
  points: number;
  /** "" when not chosen yet (D-108). */
  gradingPeriod: GradingPeriod | "";
  gradeComponent: GradeComponent | "";
  status?: string;
  /** Closed once every student was graded (D-036). */
  closed: boolean;
  /** An assessment saved in the builder but not published: students do not see it (D-040). */
  draft: boolean;
  gradedCount: number;
  rosterCount: number;
}

/** Assignments and assessments of a class, soonest due first; undated last. */
export function classWork(content: Pick<ClassContent, "activities" | "exams">): WorkItem[] {
  const progress = (item: Activity | Exam) => ({ closed: Boolean(item.closed), draft: Boolean(item.draft), gradedCount: item.gradedCount ?? 0, rosterCount: item.rosterCount ?? 0, gradingPeriod: item.gradingPeriod ?? ("" as const), gradeComponent: item.gradeComponent ?? ("" as const) });
  return [
    ...content.activities.map((item) => ({ id: item.id, title: item.title, kind: "Assignment" as const, dueAt: item.dueAt, points: item.maxScore, status: item.status, ...progress(item) })),
    ...content.exams.map((item) => ({ id: item.id, title: item.title, kind: "Assessment" as const, dueAt: item.dueAt, points: item.totalMarks, status: item.status, ...progress(item) })),
  ].sort((a, b) => (a.dueAt || "9999").localeCompare(b.dueAt || "9999"));
}

/** How many pieces of work still need a grading period or a component (D-108). */
export const gradeSetupMissing = (work: ReadonlyArray<Pick<WorkItem, "gradingPeriod" | "gradeComponent">>) => work.filter((item) => !item.gradingPeriod || !item.gradeComponent).length;

/**
 * The work students can see: drafts (assignments and assessments, D-040, D-059) are left out
 * of what is due, of "Didn't hand in", and of anything to grade.
 */
export function publishedWork(content: Pick<ClassContent, "activities" | "exams">): WorkItem[] {
  return classWork(content).filter((item) => !item.draft);
}

/** "12 of 30 graded". */
export function gradedLabel(item: Pick<WorkItem, "gradedCount" | "rosterCount">): string {
  return `${item.gradedCount} of ${item.rosterCount} graded`;
}

/**
 * Students on the class list with no handed-in work and no "not handed in" grade for
 * this assignment or assessment (D-036). An exam attempt still in progress is not in
 * the instructor's data, so the server has the last word and refuses those.
 */
export function studentsWithoutWork(store: Pick<RoleStore, "activitySubmissions" | "examSubmissions"> & Partial<Pick<RoleStore, "activityExceptions">>, item: Pick<WorkItem, "id" | "kind">, students: User[]): User[] {
  const done = new Set(
    item.kind === "Assignment"
      ? store.activitySubmissions.filter((record) => record.activityId === item.id).map((record) => record.studentId)
      : store.examSubmissions.filter((record) => record.examId === item.id).map((record) => record.studentId),
  );
  // An excused student has nothing to hand in and nothing to grade (D-062).
  const excused = new Set(item.kind === "Assignment" ? (store.activityExceptions ?? []).filter((record) => record.activityId === item.id && record.excused).map((record) => record.studentId) : []);
  return students.filter((student) => !done.has(student.id) && !excused.has(student.id));
}

/** Students given a grade without handing anything in, with that grade. */
export function notHandedInGrades(store: Pick<RoleStore, "activitySubmissions" | "examSubmissions">, item: Pick<WorkItem, "id" | "kind">, students: User[]): Array<{ student: User; score: number | null }> {
  const records = item.kind === "Assignment"
    ? store.activitySubmissions.filter((record) => record.activityId === item.id && record.notHandedIn).map((record) => ({ studentId: record.studentId, score: record.grade }))
    : store.examSubmissions.filter((record) => record.examId === item.id && record.notHandedIn).map((record) => ({ studentId: record.studentId, score: record.totalScore ?? null }));
  return records.flatMap((record) => {
    const student = students.find((user) => user.id === record.studentId);
    return student ? [{ student, score: record.score }] : [];
  });
}

export interface ModuleItem {
  kind: "material" | "activity" | "exam";
  id: string;
  title: string;
  /** "Material · Reading", "Assignment", "Assessment", "Assignment · Draft". */
  label: string;
  archived: boolean;
}

/**
 * Everything placed in each module or submodule of a class, keyed by module id:
 * materials first, then assignments and assessments. Content with no module
 * (an exam created before modules existed) is left out.
 */
export function contentByModule(content: Pick<ClassContent, "materials" | "activities" | "exams">): Map<string, ModuleItem[]> {
  const byModule = new Map<string, ModuleItem[]>();
  const add = (moduleId: string | undefined, item: ModuleItem) => {
    if (!moduleId) return;
    byModule.set(moduleId, [...(byModule.get(moduleId) ?? []), item]);
  };
  for (const item of content.materials) add(item.moduleId, { kind: "material", id: item.id, title: item.title, label: `Material · ${item.kind ?? "Study guide"}`, archived: item.status === "archived" });
  for (const item of content.activities) add(item.moduleId, { kind: "activity", id: item.id, title: item.title, label: item.draft ? "Assignment · Draft" : "Assignment", archived: false });
  for (const item of content.exams) add(item.moduleId, { kind: "exam", id: item.id, title: item.title, label: item.draft ? "Assessment · Draft" : "Assessment", archived: false });
  return byModule;
}

export interface ReviewItem {
  /** The submission's id. */
  id: string;
  kind: "activity" | "exam";
  classroomId: string;
  /** The assignment's or exam's id. */
  courseworkId: string;
  title: string;
  maxScore: number;
  student?: User;
  /** Assignment: the student's note and attachment filename. */
  submission?: ActivitySubmission;
  /** Exam: the attempt waiting for essay scores (details load when it is opened). */
  existing?: ExamSubmission;
}

/**
 * Work waiting for a grade in these classrooms: handed-in assignments without
 * a grade, then exam attempts with essays the server could not score. Exams
 * without essays are graded on submit, so they never wait here (D-032).
 */
export function reviewQueue(store: RoleStore, rooms: Classroom[]): ReviewItem[] {
  const inRooms = (classroomId: string) => rooms.some((room) => room.id === classroomId);
  const studentOf = (id: string) => store.users.find((user) => user.id === id);

  const activities: ReviewItem[] = store.activitySubmissions
    // Work of a student who was excused afterwards needs no grade (D-062).
    .filter((record) => record.status === "submitted" && record.grade === null && !record.excused && inRooms(record.classroomId))
    .flatMap((record) => {
      const activity = store.activities.find((item) => item.id === record.activityId);
      return activity
        ? [{ id: record.id, kind: "activity" as const, classroomId: record.classroomId, courseworkId: activity.id, title: activity.title, maxScore: activity.maxScore, student: studentOf(record.studentId), submission: record }]
        : [];
    });

  const exams: ReviewItem[] = store.examSubmissions
    .filter((record) => record.status === "submitted" && inRooms(record.classroomId))
    .flatMap((record) => {
      const exam = store.exams.find((item) => item.id === record.examId);
      return exam
        ? [{ id: record.id, kind: "exam" as const, classroomId: record.classroomId, courseworkId: exam.id, title: exam.title, maxScore: exam.totalMarks, student: studentOf(record.studentId), existing: record }]
        : [];
    });

  return [...activities, ...exams];
}

export interface CategoryAverage {
  graded: number;
  /** Percentage 0–100, or null when nothing is graded. */
  average: number | null;
}

const averageOf = (values: number[]) => (values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null);

/** Illustrative category averages from graded work only (classic rule). */
export function gradebookAverages(store: RoleStore, roomId: string): { activities: CategoryAverage; exams: CategoryAverage } {
  // Excused work is not counted, graded or not (D-062).
  const activityGrades = store.activitySubmissions.filter((item) => item.classroomId === roomId && item.grade !== null && item.grade !== undefined && !item.excused);
  const examGrades = store.examSubmissions.filter((item) => item.classroomId === roomId && item.status === "graded");
  const maxOf = (activityId: string) => store.activities.find((item) => item.id === activityId)?.maxScore || 1;
  return {
    activities: { graded: activityGrades.length, average: averageOf(activityGrades.map((item) => ((item.grade ?? 0) / maxOf(item.activityId)) * 100)) },
    exams: { graded: examGrades.length, average: averageOf(examGrades.map((item) => ((item.totalScore ?? 0) / (store.exams.find((exam) => exam.id === item.examId)?.totalMarks || 1)) * 100)) },
  };
}

export interface InstructorSearchResult {
  id: string;
  kind: string;
  title: string;
  classroomId: string;
  target: "class" | "material" | "assessment";
}

/** Classes, materials, and assessments, at most six (classic search). */
export function searchInstructor(store: RoleStore, rooms: Classroom[], query: string): InstructorSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const moduleRoom = new Map(store.modules.map((module) => [module.id, module.classroomId]));
  const roomIds = new Set(rooms.map((room) => room.id));
  return [
    ...rooms.map((room) => ({ id: room.id, kind: `Year ${yearOf(room)} classroom`, title: `${subjectOf(store, room)?.title || "Classroom"} · ${room.section}`, classroomId: room.id, target: "class" as const })),
    ...store.materials.filter((item) => roomIds.has(moduleRoom.get(item.moduleId) ?? "")).map((item) => ({ id: item.id, kind: "Material", title: item.title, classroomId: moduleRoom.get(item.moduleId) ?? "", target: "material" as const })),
    ...store.exams.filter((item) => active(item) && roomIds.has(item.classroomId)).map((item) => ({ id: item.id, kind: "Assessment", title: item.title, classroomId: item.classroomId, target: "assessment" as const })),
  ]
    .filter((item) => `${item.kind} ${item.title}`.toLowerCase().includes(q))
    .slice(0, 6);
}

/** A deadline on the instructor's calendar, in one of their classes. */
export interface InstructorCalendarEntry extends CalendarMark {
  /** "Assessment" or "Assignment". */
  category: string;
  /** The class the deadline belongs to. */
  classroomId?: string;
}

/**
 * The published, dated coursework of these classes, earliest first. The Overview lists the next
 * few; the Calendar page shows a whole month (D-088). No school dates: ISMS sends no school
 * calendar, so the LMS shows none (D-104).
 */
export function calendarEntries(store: RoleStore, rooms: Classroom[]): InstructorCalendarEntry[] {
  const roomIds = new Set(rooms.map((room) => room.id));
  const moduleRoom = new Map(store.modules.map((module) => [module.id, module.classroomId]));
  const entries: InstructorCalendarEntry[] = [
    ...store.exams
      .filter((item) => item.dueAt && !item.draft && item.status !== "inactive" && roomIds.has(item.classroomId))
      .map((item) => ({ id: item.id, title: item.title, date: new Date(item.dueAt ?? ""), kind: "deadline" as const, category: "Assessment", classroomId: item.classroomId })),
    ...store.activities
      .filter((item) => item.dueAt && !item.draft && roomIds.has(moduleRoom.get(item.moduleId) ?? ""))
      .map((item) => ({ id: item.id, title: item.title, date: new Date(item.dueAt ?? ""), kind: "deadline" as const, category: "Assignment", classroomId: moduleRoom.get(item.moduleId) })),
  ];
  return entries.sort((a, b) => a.date.getTime() - b.date.getTime());
}
