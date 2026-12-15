import { SchoolAnnouncements } from "../../../shared/components/schoolNews/SchoolAnnouncements";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { BirthdaysPanel } from "../components/BirthdaysPanel";
import { useInstructorSession } from "../hooks/useInstructorSession";

/** The school's announcements and this week's employee birthdays, both read from ISMS (D-107). */
export default function AnnouncementsPage() {
  const { instructorId } = useInstructorSession();
  return (
    <>
      <PageHeader title="Announcements" description="School announcements and employee birthdays from ISMS." />
      <div className="grid grid-cols-1 gap-6 @4xl:grid-cols-3">
        <SchoolAnnouncements viewer={{ id: instructorId, role: "instructor" }} className="flex min-w-0 flex-col gap-3 @4xl:col-span-2" />
        <BirthdaysPanel className="@4xl:self-start" />
      </div>
    </>
  );
}
