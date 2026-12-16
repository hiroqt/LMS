/** Instructor routes. Every screen, tab, open form, and selected submission has a URL. */
/** A class page's six sections, one tab each (D-084). */
export const CLASS_SECTIONS = ["Stream", "Classwork", "To review", "People", "Meetings", "Reports"] as const;
export type ClassSection = (typeof CLASS_SECTIONS)[number];

/**
 * Classwork's views: assignments and assessments ("work"), the modules (D-096), and the grading
 * period and component of each piece of work ("grading", D-108). "materials"
 * and "create" are only read from links made before D-096: materials now live in their modules,
 * and the create forms are pages of their own.
 */
export const CLASSWORK_VIEWS = ["work", "materials", "modules", "grading", "create"] as const;
export type ClassworkView = (typeof CLASSWORK_VIEWS)[number];
/** People's views: the class list, attendance, and character scores (D-108). */
export const PEOPLE_VIEWS = ["list", "attendance", "character"] as const;
export type PeopleView = (typeof PEOPLE_VIEWS)[number];

/**
 * Every name a link may use: the six sections, and the tabs from before D-084, which still work
 * (they land on their new place, see `placeOf`).
 */
export const CLASS_TABS = [...CLASS_SECTIONS, "Modules", "Announcements", "Materials", "Attendance", "Submissions", "Create content"] as const;
export type ClassTab = (typeof CLASS_TABS)[number];
export const isClassTab = (value: unknown): value is ClassTab => CLASS_TABS.includes(value as ClassTab);

/** Radix derives element ids from tab values, so values must not contain spaces. */
export const sectionSlug = (section: ClassSection) => section.toLowerCase().replace(/\s+/g, "-");
export const sectionFromSlug = (value: string): ClassSection => CLASS_SECTIONS.find((section) => sectionSlug(section) === value) ?? "Stream";

/** What the class page's Create menu makes (D-084). */
export type CreateKind = "material" | "assignment" | "assessment" | "announcement";

export interface ClassPlace {
  section: ClassSection;
  /** Classwork's or People's view; none for the other sections. */
  view?: ClassworkView | PeopleView;
}

/** Where a tab name (and a `view`) lands on the class page (D-084). */
export function placeOf(tab: ClassTab, view?: string | null): ClassPlace {
  switch (tab) {
    case "Announcements":
      return { section: "Stream" };
    case "Modules":
      return { section: "Classwork", view: "modules" };
    case "Materials":
      // Materials live in their modules (D-096).
      return { section: "Classwork", view: "modules" };
    case "Create content":
      return { section: "Classwork", view: "create" };
    case "Submissions":
      return { section: "To review" };
    case "Attendance":
      return { section: "People", view: "attendance" };
    case "Classwork":
      if (view === "materials") return { section: "Classwork", view: "modules" };
      return { section: "Classwork", view: CLASSWORK_VIEWS.includes(view as ClassworkView) ? (view as ClassworkView) : "work" };
    case "People":
      return { section: "People", view: PEOPLE_VIEWS.includes(view as PeopleView) ? (view as PeopleView) : "list" };
    default:
      return { section: tab };
  }
}

export type ContentType = "material" | "activity" | "exam";

/** Where a create link from before D-096 (`view=create&create=…`) opens its form, now a page of its own. */
export function createTarget(classId: string, create: string | null): string {
  if (create === "material") return instructorPaths.materialNew(classId);
  if (create === "activity") return instructorPaths.assignmentNew(classId);
  if (create === "exam") return instructorPaths.assessmentNew(classId);
  return instructorPaths.classPage(classId, "Classwork");
}
export const isContentType = (value: unknown): value is ContentType => value === "material" || value === "activity" || value === "exam";

/** The views of an exam's grading page; each has its own URL (`?view=`). */
export const GRADING_VIEWS = ["submissions", "manual-grading", "spelling-review", "item-analysis", "comments"] as const;
export type GradingView = (typeof GRADING_VIEWS)[number];
export const isGradingView = (value: unknown): value is GradingView => GRADING_VIEWS.includes(value as GradingView);

/** The parts of the assessment builder, one tab each (D-056); each has its own URL (`?tab=`). */
export const BUILDER_TABS = ["details", "questions", "settings"] as const;
export type BuilderTab = (typeof BUILDER_TABS)[number];
export const isBuilderTab = (value: unknown): value is BuilderTab => BUILDER_TABS.includes(value as BuilderTab);
const builderQuery = (tab?: BuilderTab | AssignmentTab) => (tab ? `?tab=${tab}` : "");

/** The parts of the assignment builder, one tab each (D-058); each has its own URL (`?tab=`). */
export const ASSIGNMENT_TABS = ["details", "hand-in", "dates"] as const;
export type AssignmentTab = (typeof ASSIGNMENT_TABS)[number];
export const isAssignmentTab = (value: unknown): value is AssignmentTab => ASSIGNMENT_TABS.includes(value as AssignmentTab);

/** What the Gradebook shows (D-110): one grading period's grades, or the Final Grade. In the URL as `?view=`. */
export const GRADE_VIEWS = ["midterm", "finals", "final"] as const;
export type GradeView = (typeof GRADE_VIEWS)[number];
export const gradeViewOf = (value: string | null | undefined): GradeView => GRADE_VIEWS.find((item) => item === value) ?? "midterm";

/** A month as the calendar's `?month=` value: "2026-12". */
export const monthParam = (month: Date) => `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;

export const instructorPaths = {
  overview: "/instructor",
  /** School announcements and employee birthdays (D-107). */
  announcements: "/instructor/announcements",
  classes: (year?: number | "all") => (year && year !== "all" ? `/instructor/classes?year=${year}` : "/instructor/classes"),
  /**
   * A class page, at a section (and view) or at a tab name from before D-084, which is written as
   * its new place: "Materials" is `?tab=Classwork&view=materials`.
   */
  classPage: (id: string, tab: ClassTab = "Stream", extra: { review?: string; create?: ContentType; view?: ClassworkView | PeopleView; compose?: boolean } = {}) => {
    const place = placeOf(tab, extra.view);
    const params = new URLSearchParams();
    if (place.section !== "Stream") params.set("tab", place.section);
    if (place.view && place.view !== "work" && place.view !== "list") params.set("view", place.view);
    if (extra.review) params.set("review", extra.review);
    if (extra.create) params.set("create", extra.create);
    if (extra.compose) params.set("compose", "announcement");
    const query = params.toString();
    return `/instructor/classes/${encodeURIComponent(id)}${query ? `?${query}` : ""}`;
  },
  /** One exam's grading: its attempts, the spelling review list, and item analysis. */
  examGrading: (classId: string, examId: string, view: GradingView = "submissions", extra: { review?: string } = {}) => {
    const params = new URLSearchParams();
    if (view !== "submissions") params.set("view", view);
    if (extra.review) params.set("review", extra.review);
    const query = params.toString();
    return `/instructor/classes/${encodeURIComponent(classId)}/assessments/${encodeURIComponent(examId)}/grading${query ? `?${query}` : ""}`;
  },
  /** The assessment builder (D-040). */
  assessmentNew: (classId: string, tab?: BuilderTab) => `/instructor/classes/${encodeURIComponent(classId)}/assessments/new${builderQuery(tab)}`,
  assessmentEdit: (classId: string, id: number | string, tab?: BuilderTab) => `/instructor/classes/${encodeURIComponent(classId)}/assessments/${id}/edit${builderQuery(tab)}`,
  /** "Preview as student" (built by the preview page's own stream). */
  assessmentPreview: (classId: string, id: number | string) => `/instructor/classes/${encodeURIComponent(classId)}/assessments/${id}/preview`,
  /** The assignment builder (D-058): new, or editing a draft or a published assignment. */
  assignmentNew: (classId: string, tab?: AssignmentTab) => `/instructor/classes/${encodeURIComponent(classId)}/assignments/new${builderQuery(tab)}`,
  assignmentEdit: (classId: string, id: number | string, tab?: AssignmentTab) => `/instructor/classes/${encodeURIComponent(classId)}/assignments/${id}/edit${builderQuery(tab)}`,
  /** "Preview as student" for an assignment. */
  assignmentPreview: (classId: string, id: number | string) => `/instructor/classes/${encodeURIComponent(classId)}/assignments/${id}/preview`,
  /** One assignment's grading: its students, their files, points and feedback, and Return (D-058). */
  assignmentGrading: (classId: string, id: number | string, extra: { student?: string; filter?: string; view?: string } = {}) => {
    const params = new URLSearchParams();
    if (extra.view && extra.view !== "submissions") params.set("view", extra.view);
    if (extra.filter) params.set("filter", extra.filter);
    if (extra.student) params.set("student", extra.student);
    const query = params.toString();
    return `/instructor/classes/${encodeURIComponent(classId)}/assignments/${id}/grading${query ? `?${query}` : ""}`;
  },
  /** One class material: its preview, file, and the instructor's changes to it (D-067). */
  material: (classId: string, id: number | string) => `/instructor/classes/${encodeURIComponent(classId)}/materials/${encodeURIComponent(String(id))}`,
  /** Upload a new class material on its own page. */
  materialNew: (classId: string, moduleId?: string) =>
    moduleId ? `/instructor/classes/${encodeURIComponent(classId)}/materials/new?moduleId=${encodeURIComponent(moduleId)}` : `/instructor/classes/${encodeURIComponent(classId)}/materials/new`,
  /** One top-level module of a class on its own page. */
  module: (classId: string, moduleId: string) => `/instructor/classes/${encodeURIComponent(classId)}/modules/${encodeURIComponent(moduleId)}`,
  /** A class's grading rubrics (D-062): the list, and one rubric to write or change. */
  rubrics: (classId: string) => `/instructor/classes/${encodeURIComponent(classId)}/rubrics`,
  rubricNew: (classId: string) => `/instructor/classes/${encodeURIComponent(classId)}/rubrics/new`,
  rubric: (classId: string, id: number | string) => `/instructor/classes/${encodeURIComponent(classId)}/rubrics/${id}`,
  /** A class meeting's full-screen page (D-072), in the same tab: the demo identity is per tab. */
  meeting: (classId: string, id: number | string) => `/instructor/meet/${encodeURIComponent(classId)}/${encodeURIComponent(String(id))}`,
  /** A meeting's own page in the class: attendance and the saved chat (D-072, Phase 3). */
  meetingDetails: (classId: string, id: number | string) => `/instructor/classes/${encodeURIComponent(classId)}/meetings/${encodeURIComponent(String(id))}`,
  /** The academic calendar (D-088): a whole month of school dates and class deadlines (`?month=YYYY-MM`). */
  calendar: (month?: Date) => (month ? `/instructor/calendar?month=${monthParam(month)}` : "/instructor/calendar"),
  questionSets: "/instructor/question-sets",
  questionSet: (id: number) => `/instructor/question-sets/${id}`,
  /**
   * The shell's page key. A builder's first save moves it from …/assessments/new to
   * …/assessments/{id}/edit (and the same for …/assignments/); that is the same page, so
   * focus must stay where it is.
   */
  pageKey: (pathname: string) => pathname.replace(/\/(assessments|assignments)\/\d+\/edit$/, "/$1/new"),
  /** The Gradebook (D-110) at a class and a view; Midterm is the view when none is named. */
  gradebook: (classId?: string, view: GradeView = "midterm") => {
    const params = new URLSearchParams();
    if (classId) params.set("class", classId);
    if (view !== "midterm") params.set("view", view);
    const query = params.toString();
    return `/instructor/gradebook${query ? `?${query}` : ""}`;
  },
};
