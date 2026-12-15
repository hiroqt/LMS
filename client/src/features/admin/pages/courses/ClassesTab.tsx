import { useState } from "react";
import { Button } from "../../../../shared/ui/Button";
import { Dialog, DialogContent } from "../../../../shared/ui/Dialog";
import { Field, Select } from "../../../../shared/ui/Field";
import type { AdminCourse } from "../../api/types";
import { DataTable, EmptyRow } from "../../components/DataTable";
import { LoadError, Loading } from "../../../../shared/components/LoadState";
import { Pagination } from "../../components/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import { Toolbar } from "../../components/Toolbar";
import { useAdminCourse, useAdminCourses } from "../../hooks/useAdminQueries";
import { useListState } from "../../hooks/useListState";
import { pageInfo, PAGE_SIZE, plural, when } from "../../lib/format";

const className = (course: AdminCourse) => (course.subjectCode ? `${course.subjectCode} ${course.subjectName}` : course.subjectName);

/** The class list ISMS gave the LMS for one class. */
function ClassList({ course, onClose }: { course: AdminCourse | null; onClose: () => void }) {
  const detail = useAdminCourse(course?.id ?? null);
  return (
    <Dialog open={course !== null} onOpenChange={(open) => !open && onClose()}>
      {course && (
        <DialogContent title={`Class list: ${className(course)}`} description={[course.section, course.instructorName, course.term].filter(Boolean).join(" · ")}>
          {detail.isError ? (
            <LoadError error={detail.error} what="The class list" onRetry={() => void detail.refetch()} />
          ) : !detail.data ? (
            <Loading label="Loading the class list" lines={4} />
          ) : detail.data.students.length === 0 ? (
            <p className="m-0 text-body text-muted">ISMS has no students on this class list.</p>
          ) : (
            // A long list scrolls inside the dialog: a focusable, named region, so the keyboard can scroll it (C-013).
            <div role="region" aria-label="Students on this class list" tabIndex={0} className="rounded-control focus-visible:outline-3 focus-visible:outline-focus">
              <ul className="m-0 flex list-none flex-col divide-y divide-line p-0 font-sans text-body">
                {detail.data.students.map((student) => (
                  <li key={student.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span>{student.name}</span>
                    <StatusBadge active={student.active} labels={["Enrolled", "Dropped"]} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

/** Classes: the subject + section offerings the LMS has synced from ISMS, with what each holds in the LMS. */
export function ClassesTab() {
  const list = useListState("active");
  const courses = useAdminCourses({ search: list.search || undefined, status: list.status || undefined, page: list.page, pageSize: PAGE_SIZE });
  const [shown, setShown] = useState<AdminCourse | null>(null);
  const total = courses.data?.total ?? 0;
  const filtered = Boolean(list.query) || list.status !== "active";

  return (
    <div className="flex flex-col gap-4">
      <Toolbar searchLabel="Search classes" query={list.query} onQuery={list.setQuery} onClear={filtered ? list.clear : undefined}>
        <Field label="Offered in ISMS">
          <Select value={list.status} onChange={(event) => list.setStatus(event.target.value)}>
            <option value="active">This term</option>
            <option value="inactive">No longer offered</option>
            <option value="">All classes</option>
          </Select>
        </Field>
      </Toolbar>
      {courses.isError ? (
        <LoadError error={courses.error} what="The classes" onRetry={() => void courses.refetch()} />
      ) : (
        <>
          <DataTable label="Classes" head={<tr><th scope="col">Class</th><th scope="col">Instructor</th><th scope="col">Students</th><th scope="col">In the LMS</th><th scope="col">Last activity</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr>}>
            {!courses.data ? (
              <EmptyRow columns={7}>Loading classes…</EmptyRow>
            ) : courses.data.items.length === 0 ? (
              <EmptyRow columns={7}>{filtered ? "No class matches this search." : "The LMS has not synced any class from ISMS yet."}</EmptyRow>
            ) : (
              courses.data.items.map((course) => (
                <tr key={course.id}>
                  <td>
                    <span className="flex flex-col"><span className="font-semibold">{className(course)}</span><span className="text-muted">{[course.section, course.term].filter(Boolean).join(" · ") || "—"}</span></span>
                  </td>
                  <td>{course.instructorName || "—"}</td>
                  <td className="tabular-nums">{course.students.toLocaleString()}</td>
                  <td className="text-muted">{plural(course.modules, "module")} · {plural(course.materials, "material")} · {course.coursework.toLocaleString()} coursework</td>
                  <td className="whitespace-nowrap">{when(course.lastActivityAt, "None yet")}</td>
                  <td className="whitespace-nowrap"><StatusBadge active={course.active} labels={["This term", "Not offered"]} /></td>
                  <td><Button variant="secondary" aria-label={`Class list of ${className(course)}${course.section ? `, ${course.section}` : ""}`} onClick={() => setShown(course)}>Class list</Button></td>
                </tr>
              ))
            )}
          </DataTable>
          <Pagination label="Class pages" info={pageInfo(list.page, total)} total={total} pageSize={PAGE_SIZE} onPage={list.setPage} />
        </>
      )}
      <ClassList course={shown} onClose={() => setShown(null)} />
    </div>
  );
}
