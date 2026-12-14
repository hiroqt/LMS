/**
 * Admin routes. Every page and tab has a URL. Never use a `role` query parameter here: the role
 * router reads `?role=` as a workspace switch (D-004).
 */
export type CourseTab = "classes" | "subjects";
export type UserTab = "students" | "staff" | "signed-in";

const withQuery = (path: string, params: Record<string, string | undefined>) => {
  const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  return query ? `${path}?${query}` : path;
};

export const adminPaths = {
  overview: "/admin",
  courses: (tab: CourseTab = "classes", search?: string) => withQuery("/admin/courses", { tab: tab === "classes" ? undefined : tab, q: search }),
  users: (tab: UserTab = "students", search?: string) => withQuery("/admin/users", { type: tab === "students" ? undefined : tab, q: search }),
  roles: "/admin/roles",
  audit: "/admin/audit",
  reports: "/admin/reports",
  terms: "/admin/terms",
  settings: "/admin/settings",
};
