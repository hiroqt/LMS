import { ClipboardList } from "lucide-react";
import { useState, type FormEvent } from "react";
import { SectionHeading } from "../../../../shared/components/SectionHeading";
import { componentOf, periodOf } from "../../../../shared/lib/officialGrades";
import { Button } from "../../../../shared/ui/Button";
import { EmptyState } from "../../../../shared/ui/EmptyState";
import { useToast } from "../../../../shared/ui/toast/useToast";
import { useInstructorActions } from "../../api/actions";
import { classWork, gradeSetupMissing } from "../../api/selectors";
import { ComponentOptions, PeriodOptions, type GradeSetup } from "../../components/GradeSetupFields";
import type { ClassTabProps } from "./shared";

const select = "min-h-touch w-full min-w-36 rounded-control border border-line-strong bg-surface px-3 font-sans text-body-lg text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus";

/**
 * The grading period and component of every assignment and assessment in one table (D-108).
 * Published assessments and closed work cannot be changed in their forms, so this is where
 * work made before D-108 gets its period.
 */
export function GradeSetupTab({ room, content }: ClassTabProps) {
  const actions = useInstructorActions();
  const toast = useToast();
  const work = classWork(content);
  const [draft, setDraft] = useState<Record<string, Partial<GradeSetup>>>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const missing = gradeSetupMissing(work);
  const changes = work.flatMap((item) => {
    const edited = draft[item.id];
    const next = { gradingPeriod: edited?.gradingPeriod ?? item.gradingPeriod, gradeComponent: edited?.gradeComponent ?? item.gradeComponent };
    return next.gradingPeriod !== item.gradingPeriod || next.gradeComponent !== item.gradeComponent ? [{ id: item.id, ...next }] : [];
  });

  const edit = (id: string, change: Partial<GradeSetup>) => {
    setDraft((current) => ({ ...current, [id]: { ...current[id], ...change } }));
    setSaveState("idle");
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaveState("saving");
    const result = await actions.saveGradeSetup(room.id, changes);
    setSaveState(result.ok ? "saved" : "idle");
    // On a refusal the choices stay on screen; the ones already saved no longer count as changes.
    if (result.ok) setDraft({});
    else toast.show({ title: "Could not save every change", description: result.message, tone: "danger" });
  };

  if (!work.length) return <EmptyState icon={<ClipboardList />} title="No classwork yet" description="Assignments and assessments appear here once you create them." />;
  return (
    <form noValidate onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <SectionHeading title="Grading" />
        <p className="m-0 text-body text-muted">
          Choose the term each piece of work belongs to and the part of the official grade it counts toward. The Gradebook works the grades out from this.
        </p>
        <p className="m-0 text-body text-ink">
          {missing === 0 ? "Every piece of work has a grading period and a component." : `${missing} of ${work.length} still ${missing === 1 ? "needs" : "need"} a grading period or a component.`}
        </p>
      </div>
      <div role="region" aria-labelledby="grade-setup-caption" tabIndex={0} className="overflow-x-auto rounded-card border border-line bg-surface focus-visible:outline-3 focus-visible:outline-focus">
        <table className="w-full min-w-[40rem] border-collapse text-left font-sans text-body">
          <caption id="grade-setup-caption" className="px-4 pt-3 text-left font-semibold">Period and component</caption>
          <thead className="text-muted">
            <tr>{["Classwork", "Grading period", "Counts toward"].map((heading) => <th key={heading} scope="col" className="px-4 py-3 font-medium">{heading}</th>)}</tr>
          </thead>
          <tbody>
            {work.map((item) => (
              <tr key={item.id} className="border-t border-line align-top">
                <th scope="row" className="px-4 py-3 font-semibold break-words">
                  {item.title}
                  <span className="block font-normal text-muted">{item.kind}{item.draft ? " · Draft" : item.closed ? " · Closed" : ""}</span>
                </th>
                <td className="px-4 py-2">
                  <select aria-label={`Grading period, ${item.title}`} value={draft[item.id]?.gradingPeriod ?? item.gradingPeriod} onChange={(event) => edit(item.id, { gradingPeriod: periodOf(event.target.value) })} className={select}>
                    <PeriodOptions />
                  </select>
                </td>
                <td className="px-4 py-2">
                  <select aria-label={`Counts toward, ${item.title}`} value={draft[item.id]?.gradeComponent ?? item.gradeComponent} onChange={(event) => edit(item.id, { gradeComponent: componentOf(event.target.value) })} className={select}>
                    <ComponentOptions />
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={saveState === "saving"} disabled={!changes.length}>Save changes</Button>
        <p role="status" className="m-0 min-h-6 text-body text-muted">
          {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : changes.length ? `${changes.length} not saved yet` : ""}
        </p>
      </div>
    </form>
  );
}
