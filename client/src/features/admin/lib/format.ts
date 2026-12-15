import { formatDateTime } from "../../../shared/lib/format";
import type { PageInfo } from "../components/Pagination";

export const PAGE_SIZE = 20;

/** The current page with up to two neighbours on each side, for the pager. */
export function pageInfo(page: number, total: number, pageSize: number = PAGE_SIZE): PageInfo {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const first = Math.max(1, Math.min(current - 2, pageCount - 4));
  const pageNumbers = Array.from({ length: Math.min(5, pageCount) }, (_, index) => first + index);
  return { page: current, pageCount, pageNumbers };
}

/** "Oct 23, 9:00 AM", or a plain word when there is no time to show. */
export const when = (value: string | null | undefined, none = "Never") => (value ? formatDateTime(value) : none);

/** "82%", or a dash when there is nothing to measure yet. */
export const percent = (value: number | null | undefined) => (value === null || value === undefined ? "—" : `${Math.round(value * 10) / 10}%`);

export const plural = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

const ROLE_NAMES: Record<string, string> = { admin: "Admin", instructor: "Instructor", student: "Student", staff: "Staff" };

export const roleName = (role: string) => ROLE_NAMES[role] ?? role;

const CATEGORY_NAMES: Record<string, string> = {
  auth: "Sign-ins",
  content: "Class content",
  coursework: "Coursework",
  grading: "Grading",
  files: "Files",
  system: "System configuration",
  reports: "Reports",
  meetings: "Class meetings",
};

/** The audit categories the API writes, in words; an unknown one shows as it is stored. */
export const categoryName = (category: string) => CATEGORY_NAMES[category] ?? category.charAt(0).toUpperCase() + category.slice(1);
