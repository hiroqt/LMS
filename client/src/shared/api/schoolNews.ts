import { getJson } from "./http";
import type { Viewer } from "./viewer";

/*
 * School announcements and employee birthdays (D-107). The LMS API reads them from ISMS and
 * decides from who is signed in what they may see: nothing here chooses an audience or a branch.
 */

export interface SchoolAnnouncement {
  id: string;
  title: string;
  /** Plain text with line breaks, as typed in ISMS. */
  message: string;
  audience: "everyone" | "students" | "personnel";
  postedAt: string | null;
  postedByName: string | null;
  /** The files themselves stay in ISMS. */
  hasAttachments: boolean;
}

interface FromIsms {
  /** False when this LMS is not connected to a source of school news. */
  available: boolean;
  asOf: string | null;
  /** ISMS could not be reached: this is the copy read at `asOf`. */
  isStale: boolean;
}

export interface SchoolAnnouncements extends FromIsms {
  items: SchoolAnnouncement[];
}

export interface Birthday {
  name: string;
  position: string | null;
  department: string | null;
  /** This week's date, "2026-10-23". The year of birth is never sent. */
  date: string;
}

export interface BirthdayWeek extends FromIsms {
  weekStart: string | null;
  weekEnd: string | null;
  items: Birthday[];
}

// ISMS can be slow to answer the first read of the day, and the API retries it.
const timeoutMs = 25_000;

export const fetchSchoolAnnouncements = (viewer: Viewer, signal?: AbortSignal) =>
  getJson<SchoolAnnouncements>("/api/me/school-announcements", { identity: true, viewer, signal, timeoutMs });

/** Instructors only; the API refuses a student. */
export const fetchBirthdays = (viewer: Viewer, signal?: AbortSignal) =>
  getJson<BirthdayWeek>("/api/me/birthdays", { identity: true, viewer, signal, timeoutMs });

/** "2026-10-23" as that day in the reader's own calendar (`new Date(text)` would read it as UTC). */
export function dayOf(text: string): Date {
  const [year = 0, month = 1, day = 1] = text.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export const isSameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
