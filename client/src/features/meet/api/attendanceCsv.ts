import { csvCell } from "../../../shared/lib/csv";
import type { AttendancePerson, Meeting } from "./meetings";

export { csvCell };

const stamp = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

/** "2026-10-23 09:05" in the browser's time zone, or empty. */
const when = (iso: string | null) => (iso ? stamp.format(new Date(iso)).replace(",", "") : "");

/** The meeting's attendance as CSV, with a byte-order mark so spreadsheet apps read it as UTF-8. */
export function attendanceCsv(people: readonly AttendancePerson[]): string {
  const header = ["Name", "Role", "On the class list", "Joined", "First joined", "Last left", "Times joined", "Minutes"];
  const rows = people.map((p) => [p.name, p.role === "instructor" ? "Instructor" : "Student", p.onClassList ? "Yes" : "No", p.joined ? "Yes" : "No", when(p.firstJoinedAt), when(p.lastLeftAt), p.stays, p.minutesIn]);
  return "﻿" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** "intro-to-programming-meeting-attendance-2026-10-23.csv" */
export function attendanceFileName(meeting: Pick<Meeting, "title" | "startedAt" | "scheduledStart">): string {
  const slug = meeting.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "meeting";
  const at = meeting.startedAt ?? meeting.scheduledStart;
  return `${slug}-attendance${at ? `-${when(at).slice(0, 10)}` : ""}.csv`;
}
