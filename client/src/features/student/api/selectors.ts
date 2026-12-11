import { inMonth, monthGrid, type CalendarMark } from "../../../shared/lib/calendar";
import { moduleTree } from "../../../shared/lib/moduleTree";
import type { AcademicEvent, Assessment, CourseModule, Material, StudentCatalog, StudentProgress } from "./types";

export { inMonth, monthGrid };
export { upcomingSchoolEvents } from "../../../shared/lib/schoolNews";

/*
 * Pure rules shared by the rebuilt Student screens. Each mirrors the classic
 * UI's logic (removed at cutover) so counts, groups, and order stayed identical.
 */

export const DAY = 86_400_000;

/** Completed = locally completed quizzes/exams + submitted assignments. */
export function completedIds(progress: StudentProgress, catalog: Pick<StudentCatalog, "activitySubmissions">): string[] {
  return [...new Set([...progress.completed, ...Object.keys(catalog.activitySubmissions)])];
}

/** The week runs Sunday 00:00 to the next Sunday 00:00, in local time. */
export function weekBounds(now: number): { start: Date; end: Date } {
  const today = new Date(now);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay());
  return { start, end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7) };
}

/** Work without a due date sorts last and is never missing or due this week. */
const due = (item: Assessment) => (item.dueAt ? new Date(item.dueAt).getTime() : Number.POSITIVE_INFINITY);
const byDue = (a: Assessment, b: Assessment) => due(a) - due(b);

/**
 * Still to do: not handed in and not excused. Excused work (D-062) is never due, missing, or
 * late in the student's lists; work handed in before the excuse stays done.
 */
export const needsWork = (item: Pick<Assessment, "id" | "excused">, completed: string[]) => !completed.includes(item.id) && !item.excused;

/** Missing: still to do and past its due date. The one rule for Tasks' Missing and the Missing badge. */
export const isMissing = (item: Assessment, completed: string[], now: number) => needsWork(item, completed) && due(item) < now;

/** Up to three unfinished items with a future due date, soonest first. */
export function dueSoon(assessments: Assessment[], completed: string[], now: number, limit = 3): Assessment[] {
  return assessments.filter((item) => needsWork(item, completed) && due(item) >= now).sort(byDue).slice(0, limit);
}

export function dueThisWeek(assessments: Assessment[], completed: string[], now: number): Assessment[] {
  const { end } = weekBounds(now);
  return assessments.filter((item) => needsWork(item, completed) && due(item) >= now && due(item) < end.getTime());
}

export const TASK_STATUSES = ["Due soon", "Due this week", "Missing", "Done"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface TaskGroup {
  status: TaskStatus;
  description: string;
  items: Assessment[];
}

export function taskGroups(assessments: Assessment[], completed: string[], now: number): TaskGroup[] {
  const open = (item: Assessment) => needsWork(item, completed);
  return [
    { status: "Due soon", description: "Work with a future due date", items: assessments.filter((item) => open(item) && due(item) >= now) },
    { status: "Due this week", description: "Unfinished work due before the week ends", items: dueThisWeek(assessments, completed, now) },
    { status: "Missing", description: "Work past its due date that has not been submitted", items: assessments.filter((item) => isMissing(item, completed, now)) },
    { status: "Done", description: "Work you have submitted: assessments, activities, and assignments", items: assessments.filter((item) => completed.includes(item.id)) },
  ].map((group) => ({ ...group, items: [...group.items].sort(byDue) })) as TaskGroup[];
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return TASK_STATUSES.includes(value as TaskStatus);
}

const eventDate = (item: AcademicEvent) => new Date(`${item.date}T00:00:00`);

export function schoolEventsThisWeek(events: AcademicEvent[], now: number): AcademicEvent[] {
  const { start, end } = weekBounds(now);
  return events.filter((item) => eventDate(item) >= start && eventDate(item) < end).sort((a, b) => eventDate(a).getTime() - eventDate(b).getTime());
}

export interface CalendarEntry extends CalendarMark {
  /** Present for assessment deadlines; absent for school events. */
  assessment?: Assessment;
  category?: string;
}

/** Assessment deadlines (at their due time) and school events (at noon, all day). */
export function calendarEntries(assessments: Assessment[], events: AcademicEvent[]): CalendarEntry[] {
  return [
    ...assessments.filter((item) => item.dueAt).map((item) => ({ id: item.id, title: item.title, date: new Date(item.dueAt), kind: "deadline" as const, assessment: item })),
    ...events.map((item) => ({ id: item.id, title: item.title, date: new Date(`${item.date}T12:00:00`), kind: "event" as const, category: item.category })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime());
}

export interface SearchResult {
  kind: string;
  title: string;
  id: string;
  target: "class" | "assessment" | "material";
}

/** Classes, assessments, and materials matching the query; at most six, like the classic search. */
export function searchWorkspace(query: string, catalog: Pick<StudentCatalog, "courses" | "assessments" | "materials">): SearchResult[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  return [
    ...catalog.courses.filter((item) => `${item.name} ${item.section}`.toLowerCase().includes(q)).map((item) => ({ kind: "Class", title: item.name, id: item.id, target: "class" as const })),
    ...catalog.assessments.filter((item) => `${item.title} ${item.type}`.toLowerCase().includes(q)).map((item) => ({ kind: item.type, title: item.title, id: item.id, target: "assessment" as const })),
    ...catalog.materials.filter((item) => item.title.toLowerCase().includes(q)).map((item) => ({ kind: "Material", title: item.title, id: item.id, target: "material" as const })),
  ].slice(0, 6);
}

/** Correct answers in a submitted attempt. */
export function scoreAttempt(questions: Array<{ correct: number }>, answers: Record<number, number>): number {
  return questions.reduce((total, question, index) => total + (answers[index] === question.correct ? 1 : 0), 0);
}

export { greeting } from "../../../shared/lib/greeting";

export interface ModuleEntry {
  kind: "material" | "assessment";
  id: string;
  title: string;
  /** "Reading", "Quiz", "Assignment"… */
  type: string;
}

export interface ModuleSection {
  module: CourseModule;
  entries: ModuleEntry[];
  submodules: Array<{ module: CourseModule; entries: ModuleEntry[] }>;
}

/** A module or submodule's materials, in the order the instructor added them. */
export interface MaterialGroup {
  id: string;
  title: string;
  materials: Material[];
  /** Submodules with materials; a submodule never has its own. */
  submodules: MaterialGroup[];
}

/**
 * A class's materials grouped by module, then submodule, in the instructor's order (D-067).
 * Modules and submodules with no materials are left out; a material whose module is unknown
 * goes in "Other materials" at the end.
 */
export function materialsByModule(catalog: Pick<StudentCatalog, "modules" | "materials">, courseId: string): MaterialGroup[] {
  const mine = catalog.materials.filter((item) => item.courseId === courseId);
  const of = (moduleId: string) => mine.filter((item) => item.moduleId === moduleId);
  const tree = moduleTree(catalog.modules.filter((item) => item.courseId === courseId));
  const groups = tree
    .map(({ module, submodules }) => ({
      id: module.id,
      title: module.title,
      materials: of(module.id),
      submodules: submodules.map((sub) => ({ id: sub.id, title: sub.title, materials: of(sub.id), submodules: [] })).filter((sub) => sub.materials.length > 0),
    }))
    .filter((group) => group.materials.length > 0 || group.submodules.length > 0);
  const placed = new Set(groups.flatMap((group) => [...group.materials, ...group.submodules.flatMap((sub) => sub.materials)]).map((item) => item.id));
  const other = mine.filter((item) => !placed.has(item.id));
  return other.length ? [...groups, { id: "other", title: "Other materials", materials: other, submodules: [] }] : groups;
}

/** The class's materials in reading order: module by module, each module's own before its submodules'. */
export function materialSequence(catalog: Pick<StudentCatalog, "modules" | "materials">, courseId: string): Material[] {
  return materialsByModule(catalog, courseId).flatMap((group) => [...group.materials, ...group.submodules.flatMap((sub) => sub.materials)]);
}

/** Newest first; equal dates keep their order. */
export const newestFirst = (materials: readonly Material[]) => [...materials].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/**
 * A class's modules in order, each with its submodules and the materials and
 * assessments placed directly in each (D-033). Materials come first.
 */
export function courseModules(catalog: Pick<StudentCatalog, "modules" | "materials" | "assessments">, courseId: string): ModuleSection[] {
  const entriesOf = (moduleId: string): ModuleEntry[] => [
    ...catalog.materials.filter((item) => item.courseId === courseId && item.moduleId === moduleId).map((item) => ({ kind: "material" as const, id: item.id, title: item.title, type: item.kind })),
    ...catalog.assessments.filter((item) => item.courseId === courseId && item.moduleId === moduleId).map((item) => ({ kind: "assessment" as const, id: item.id, title: item.title, type: item.type })),
  ];
  return moduleTree(catalog.modules.filter((item) => item.courseId === courseId)).map(({ module, submodules }) => ({
    module,
    entries: entriesOf(module.id),
    submodules: submodules.map((sub) => ({ module: sub, entries: entriesOf(sub.id) })),
  }));
}

/** The module page's columns, in order (D-073). */
export const TOPIC_CATEGORIES = ["Assessments", "Activities", "Assignments", "Materials"] as const;
export type TopicCategory = (typeof TOPIC_CATEGORIES)[number];

export type TopicEntry = ModuleEntry;

/** A column's items from one place: the module itself (no `submodule`) or one of its submodules. */
export interface TopicSection {
  submodule?: CourseModule;
  entries: TopicEntry[];
}

export interface Topic {
  module: CourseModule;
  /** Every submodule in order, empty ones included, with its items in column order (D-073). */
  submodules: Array<{ module: CourseModule; entries: Array<TopicEntry & { category: TopicCategory }> }>;
  /**
   * One per category in column order. `entries` is everything in the category; `sections` splits
   * it into the module's own items first, then each submodule that has some, in submodule order.
   */
  groups: Array<{ category: TopicCategory; entries: TopicEntry[]; sections: TopicSection[] }>;
}

/**
 * Where a piece of coursework is listed in a topic (D-070): a category label
 * that names an activity wins, then hand-in work (assignments), then the rest
 * (quizzes and exams) are assessments.
 */
export function topicCategory(item: Pick<Assessment, "type" | "kind">): Exclude<TopicCategory, "Materials"> {
  if (/activit/i.test(item.type)) return "Activities";
  return item.kind === "activity" ? "Assignments" : "Assessments";
}

/**
 * One top-level module of a class (a "topic" on the student's Modules tab)
 * with everything placed in it or its submodules, grouped by category and,
 * inside each category, by submodule (D-073).
 * Undefined when the module is not a topic of that class.
 */
export function courseTopic(catalog: Pick<StudentCatalog, "modules" | "materials" | "assessments">, courseId: string, topicId: string): Topic | undefined {
  const section = courseModules(catalog, courseId).find((item) => item.module.id === topicId);
  if (!section) return undefined;
  const categoryOf = (entry: TopicEntry): TopicCategory => {
    if (entry.kind === "material") return "Materials";
    const work = catalog.assessments.find((item) => item.id === entry.id);
    return work ? topicCategory(work) : "Assessments";
  };
  const places: TopicSection[] = [{ entries: section.entries }, ...section.submodules.map((sub) => ({ submodule: sub.module, entries: sub.entries }))];
  return {
    module: section.module,
    submodules: section.submodules.map((sub) => ({
      module: sub.module,
      entries: sub.entries
        .map((entry) => ({ ...entry, category: categoryOf(entry) }))
        .sort((a, b) => TOPIC_CATEGORIES.indexOf(a.category) - TOPIC_CATEGORIES.indexOf(b.category)),
    })),
    groups: TOPIC_CATEGORIES.map((category) => {
      const sections = places
        .map((place) => ({ ...place, entries: place.entries.filter((entry) => categoryOf(entry) === category) }))
        .filter((place) => place.entries.length > 0);
      return { category, entries: sections.flatMap((place) => place.entries), sections };
    }),
  };
}

/** Visible instructor score for an assessment, or null when ungraded / held. */
export function assessmentGrade(
  catalog: Pick<StudentCatalog, "activitySubmissions" | "examGrades">,
  assessment: Pick<Assessment, "id" | "kind">,
): number | null {
  if (assessment.kind === "activity") {
    return catalog.activitySubmissions[assessment.id]?.grade ?? null;
  }
  return catalog.examGrades[assessment.id]?.totalScore ?? null;
}
