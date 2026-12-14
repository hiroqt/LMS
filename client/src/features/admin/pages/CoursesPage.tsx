import { PageHeader } from "../../../shared/layout/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../shared/ui/Tabs";
import { useSearchParam } from "../hooks/useSearchParam";
import type { CourseTab } from "../paths";
import { ClassesTab } from "./courses/ClassesTab";
import { SubjectsTab } from "./courses/SubjectsTab";

/** Course management (D-105): classes and subjects as ISMS has them. Read-only: ISMS owns subjects, sections, schedules and enrollment. */
export default function CoursesPage() {
  const [tabParam, setTab] = useSearchParam("tab");
  const tab: CourseTab = tabParam === "subjects" ? "subjects" : "classes";

  return (
    <>
      <PageHeader
        title="Course management"
        description="Classes, their instructors and class lists come from ISMS, which is where subjects, sections and enrollment are changed. The LMS shows what each class holds here."
      />
      <Tabs value={tab} onValueChange={(value) => setTab(value === "subjects" ? "subjects" : undefined)}>
        <TabsList aria-label="Course management sections">
          <TabsTrigger value="classes">Classes</TabsTrigger>
          <TabsTrigger value="subjects">Subjects</TabsTrigger>
        </TabsList>
        <TabsContent value="classes">{tab === "classes" && <ClassesTab />}</TabsContent>
        <TabsContent value="subjects">{tab === "subjects" && <SubjectsTab />}</TabsContent>
      </Tabs>
    </>
  );
}
