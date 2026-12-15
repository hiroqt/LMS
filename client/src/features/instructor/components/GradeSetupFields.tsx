import { COMPONENT_LABELS, GRADE_COMPONENTS, GRADING_PERIODS, PERIOD_LABELS, componentOf, periodOf, type GradeComponent, type GradingPeriod } from "../../../shared/lib/officialGrades";
import { Field, Select } from "../../../shared/ui/Field";

export interface GradeSetup {
  gradingPeriod: GradingPeriod | "";
  gradeComponent: GradeComponent | "";
}

/** The options of a grading period select; "" is "Not chosen yet". */
export function PeriodOptions({ unset = true }: { unset?: boolean }) {
  return (
    <>
      {unset && <option value="">Not chosen yet</option>}
      {GRADING_PERIODS.map((item) => <option key={item} value={item}>{PERIOD_LABELS[item]}</option>)}
    </>
  );
}

export function ComponentOptions() {
  return (
    <>
      <option value="">Not chosen yet</option>
      {GRADE_COMPONENTS.map((item) => <option key={item} value={item}>{COMPONENT_LABELS[item]}</option>)}
    </>
  );
}

/** Grading period and component on the assignment and assessment forms (D-108). Both can wait until later. */
export function GradeSetupFields({ value, errors, onChange, focus }: { value: GradeSetup; errors: Partial<Record<keyof GradeSetup, string>>; onChange: (change: Partial<GradeSetup>) => void; focus: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2">
      <Field label="Grading period" hint="The term this work belongs to." error={errors.gradingPeriod}>
        <Select data-focus={`${focus}:gradingPeriod`} value={value.gradingPeriod} onChange={(event) => onChange({ gradingPeriod: periodOf(event.target.value) })}>
          <PeriodOptions />
        </Select>
      </Field>
      <Field label="Counts toward" hint="The part of the official grade." error={errors.gradeComponent}>
        <Select data-focus={`${focus}:gradeComponent`} value={value.gradeComponent} onChange={(event) => onChange({ gradeComponent: componentOf(event.target.value) })}>
          <ComponentOptions />
        </Select>
      </Field>
    </div>
  );
}
