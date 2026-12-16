import type { GradeComponent, GradingPeriod } from "../../../shared/lib/officialGrades";
import type { MaterialFile } from "../../../shared/api/materials";
import type { FileTypeKey, RubricScore, SubmissionKind, SubmittedFile } from "../../../shared/api/overview";

/** The shared role store (tmcc-lms-roles-v1) as the Instructor UI uses it. */

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  /** Students: the school ID number (D-108); absent until ISMS sends one. */
  studentNo?: string;
  role: string;
  status: string;
  /** "isms" when the record is copied from ISMS (D-031); absent for demo and local records. */
  source?: string;
}

export interface Subject {
  id: string;
  code: string;
  title: string;
  description?: string;
  source?: string;
}

export interface Classroom {
  id: string;
  subjectId: string;
  /** The ISMS subject id, which question sets are filed under (D-034). */
  ismsSubjectId?: number;
  instructorId: string;
  section: string;
  yearLevel?: number;
  term?: string;
  enrollmentCode?: string;
  status: string;
  createdAt?: string;
  source?: string;
  /** Meeting days and times from ISMS, e.g. "MW 08:00–09:30". */
  schedule?: string;
}

export interface Enrollment {
  id?: string;
  classroomId: string;
  studentId: string;
  status: string;
  source?: string;
}

export interface Module {
  id: string;
  classroomId: string;
  /** Set on a submodule: the module it belongs to (one level, D-033). */
  parentId?: string;
  title: string;
  order?: number;
}

export interface Material {
  id: string;
  moduleId: string;
  classroomId?: string;
  title: string;
  kind?: string;
  description?: string;
  /** Text only, for materials made before uploads; `file` is the real file (D-067). */
  fileName?: string;
  fileType?: string;
  fileSize?: string;
  /** The uploaded file, with its preview state. */
  file?: MaterialFile | null;
  /** One YouTube video (D-101). */
  videoUrl?: string;
  uploadedAt?: string;
  status?: string;
  createdAt?: string;
}

export interface Activity {
  id: string;
  moduleId: string;
  title: string;
  /** One or two sentences for cards and lists. */
  description?: string;
  instructions?: string;
  dueAt?: string;
  /** When students first see it; absent means at once. */
  availableFrom?: string;
  maxScore: number;
  allowLate?: boolean;
  /** The last moment late work is accepted (D-054). */
  closeAt?: string;
  allowResubmission?: boolean;
  /** When students see a grade (D-054). */
  gradeRelease?: "immediate" | "returned";
  /** What students hand in, which files and how many, and the "my own work" statement (D-058, contract §5). */
  submissionKinds?: SubmissionKind[];
  allowedFileTypes?: FileTypeKey[];
  maxFiles?: number;
  honorStatement?: boolean;
  /** Percent off the earned score per calendar day late (0 is none) and its cap (D-062, contract §10). */
  latePenaltyPercentPerDay?: number;
  latePenaltyMaxPercent?: number;
  /** The rubric it is graded with, when it has one (contract §12). */
  rubricId?: number;
  /** The term and the part of the official grade it counts toward (D-108); absent when not chosen. */
  gradingPeriod?: GradingPeriod;
  gradeComponent?: GradeComponent;
  /** Saved from the assignment builder without publishing; students cannot see it (D-058). */
  draft?: boolean;
  status?: string;
  /** Closed with the close action once every student was graded (D-036). */
  closed?: boolean;
  /** Students on the class list with a grade, and how many are on it (from the server). */
  gradedCount?: number;
  rosterCount?: number;
  createdAt?: string;
}

export interface ExamQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  points?: number;
}

export interface Exam {
  id: string;
  classroomId: string;
  moduleId?: string;
  title: string;
  instructions?: string;
  dueAt?: string;
  totalMarks: number;
  timeLimitMinutes?: number;
  attempts?: number;
  /** See Activity.gradingPeriod (D-108). */
  gradingPeriod?: GradingPeriod;
  gradeComponent?: GradeComponent;
  status?: string;
  /** See Activity.closed (D-036). */
  closed?: boolean;
  /** Saved from the assessment builder without publishing; students cannot see it (D-040). */
  draft?: boolean;
  gradedCount?: number;
  rosterCount?: number;
  createdAt?: string;
  questions?: ExamQuestion[];
}

export interface ActivitySubmission {
  id: string;
  activityId: string;
  classroomId: string;
  studentId: string;
  /** 1 for the first version; a student who resubmits has several (the latest counts). */
  attemptNumber?: number;
  submissionText?: string;
  /** A file name typed before files were uploaded (D-055); empty for newer work. */
  fileAttachmentUrl?: string;
  /** A link the student handed in. */
  link?: string;
  /** The uploaded files of this version (D-055). */
  files?: SubmittedFile[];
  /** `submitted`, `graded`, or `returned` (D-054). Instructors never receive drafts or versions taken back. */
  status: string;
  /** Handed in after the due date (the student's own, when they have one). */
  late?: boolean;
  /** Calendar days late, the percent the penalty takes off, whether it is waived, and the points before it (contract §10). `grade` is the score after the penalty. */
  daysLate?: number;
  penaltyPercent?: number;
  penaltyWaived?: boolean;
  rawScore?: number | null;
  /** The level chosen for each criterion, when graded with a rubric (contract §12). */
  rubricScores?: RubricScore[];
  /** The student is excused from this assignment (contract §11): nothing to grade. */
  excused?: boolean;
  submittedAt?: string;
  gradedAt?: string;
  grade: number | null;
  feedback?: string;
  /** A grade given to a student who handed in nothing (D-036). */
  notHandedIn?: boolean;
}

export interface ExamSubmission {
  id: string;
  examId: string;
  classroomId: string;
  studentId: string;
  status: string;
  totalScore?: number;
  feedback?: string;
  answers?: Record<number, number>;
  submittedAt?: string;
  gradedAt?: string;
  gradedBy?: string;
  notHandedIn?: boolean;
}

export interface Announcement {
  id: string;
  classroomId: string;
  instructorId: string;
  title: string;
  message: string;
  createdAt: string;
  status?: string;
}

export interface GradebookSetting {
  activityWeight: number;
  examWeight: number;
  passingScore: number;
}

export interface CharacterScore {
  classroomId: string;
  studentId: string;
  gradingPeriod: GradingPeriod;
  score: number;
}

export interface AttendanceRecord {
  id: number;
  classroomId: string;
  /** The term these days count toward (D-108); absent when not chosen. */
  gradingPeriod?: GradingPeriod;
  year: number;
  month: number;
  schoolDays: number;
  /** Days present by student id. */
  daysPresent: Record<string, number>;
}

export interface ActivityException {
  activityId: string;
  classroomId: string;
  studentId: string;
  dueAt?: string;
  closeAt?: string;
  excused: boolean;
}

export interface RoleStore {
  users: User[];
  subjects: Subject[];
  classrooms: Classroom[];
  enrollments: Enrollment[];
  modules: Module[];
  materials: Material[];
  activities: Activity[];
  exams: Exam[];
  activitySubmissions: ActivitySubmission[];
  examSubmissions: ExamSubmission[];
  announcements?: Announcement[];
  gradebookSettings: Record<string, GradebookSetting>;
  attendance: AttendanceRecord[];
  characterScores: CharacterScore[];
  /** Each student's own dates or excuse for an assignment (contract §11). */
  activityExceptions: ActivityException[];
  systemAdministration?: { settings: { currentTermId: string }; terms: Array<{ id: string; name: string }> };
}

export interface AuditEvent {
  actorId: string;
  actorName: string;
  actorRole: "instructor";
  category: string;
  action: string;
  target: string;
  targetId: string;
  summary: string;
}
