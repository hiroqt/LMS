/**
 * What /api/admin sends (server/src/Lms.Api/Admin/AdminModels.cs). School records come from ISMS
 * and are read-only; activity and learning figures are counted from the LMS database. A figure the
 * LMS cannot know is null, never made up.
 */

/** "isms": the whole school. "lms": only what the LMS has synced (see `note` for why). */
export type DataSource = "isms" | "lms";

export interface Sourced {
  source: DataSource;
  note: string | null;
}

export interface AdminSummary extends Sourced {
  term: string | null;
  totals: {
    students: number;
    studentsEnrolledThisTerm: number;
    faculty: number;
    teachingThisTerm: number;
    activeCourses: number;
    lmsClasses: number;
  };
  activeUsers: {
    now: number;
    today: number;
    week: number;
    month: number;
    students: number;
    instructors: number;
    admins: number;
    everSignedIn: number;
  };
  asOf: string;
}

export interface AdminDay {
  /** yyyy-MM-dd, a calendar day in the school's time zone. */
  date: string;
  materials: number;
  coursework: number;
  announcements: number;
  submissions: number;
  studentsSubmitting: number;
  comments: number;
  signIns: number;
  changes: number;
}

export interface AdminClassActivity {
  classId: string;
  name: string;
  section: string | null;
  instructor: string;
  newContent: number;
  submissions: number;
}

export interface AdminAuditRow {
  id: number;
  at: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  category: string;
  action: string;
  target: string;
  targetId: string | null;
  summary: string;
}

export interface AdminActivity {
  days: number;
  series: AdminDay[];
  classes: AdminClassActivity[];
  recent: AdminAuditRow[];
}

export interface AdminClassAnalytics {
  classId: string;
  name: string;
  section: string | null;
  instructor: string;
  students: number;
  coursework: number;
  expected: number;
  handedIn: number;
  submissionRate: number | null;
  averageScore: number | null;
  awaitingGrading: number;
}

export interface AdminAnalytics {
  classes: number;
  classesWithCoursework: number;
  publishedCoursework: number;
  expected: number;
  handedIn: number;
  submissionRate: number | null;
  onTimeRate: number | null;
  averageScore: number | null;
  graded: number;
  awaitingGrading: number;
  byClass: AdminClassAnalytics[];
}

export type IntegrationStatus = "ok" | "warning" | "down" | "off";

export interface AdminIntegration {
  key: string;
  name: string;
  status: IntegrationStatus;
  detail: string;
  at: string | null;
}

export interface AdminIntegrations {
  items: AdminIntegration[];
  checkedAt: string;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export type UserKind = "students" | "staff" | "signed-in";

export interface AdminUser {
  id: string;
  number: string | null;
  name: string;
  email: string | null;
  /** "student", "staff", or for the signed-in list the LMS role. */
  kind: string;
  active: boolean;
  position: string | null;
  department: string | null;
  faculty: boolean;
  teaching: boolean;
  lastSeenAt: string | null;
  lastSignInAt: string | null;
  signIns: number;
}

export type AdminUserPage = Paged<AdminUser> & Sourced;

export interface AdminRole {
  key: string;
  name: string;
  description: string;
  ismsAccountTypes: number[];
  can: string[];
  cannot: string[];
  signedIn: number;
  activeThisMonth: number;
}

export interface AdminRoles {
  items: AdminRole[];
  signInWithIsmsAccounts: boolean;
}

export interface AdminCourse {
  id: string;
  subjectCode: string | null;
  subjectName: string;
  section: string | null;
  instructorId: string;
  instructorName: string;
  term: string | null;
  active: boolean;
  students: number;
  modules: number;
  materials: number;
  coursework: number;
  lastActivityAt: string | null;
  syncedAt: string;
}

export interface AdminCourseDetail {
  course: AdminCourse;
  students: { id: string; name: string; active: boolean }[];
}

export interface AdminSubject {
  id: number;
  code: string | null;
  name: string;
  units: number | null;
  active: boolean;
  lmsClasses: number;
}

export type AdminSubjectPage = Paged<AdminSubject> & Sourced;

export interface AdminTermRow {
  id: number;
  name: string;
  isCurrent: boolean;
  /** Null when ISMS did not say. */
  active: boolean | null;
  lmsClasses: number;
}

export interface AdminTerms extends Sourced {
  current: string | null;
  schoolYears: AdminTermRow[];
  semesters: AdminTermRow[];
}

export interface AdminAuditPage extends Paged<AdminAuditRow> {
  categories: string[];
}

export interface AdminSettingValues {
  schoolName: string;
  supportEmail: string;
  signInNotice: string;
}

export interface AdminSettings {
  values: AdminSettingValues;
  server: { name: string; value: string; help: string }[];
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface AdminReport {
  key: string;
  name: string;
  description: string;
  rows: number;
}

export interface ListFilters {
  search?: string;
  status?: string;
  page: number;
  pageSize: number;
}

export interface AuditFilters {
  category?: string;
  role?: string;
  search?: string;
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}
