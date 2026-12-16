import { useState, type FormEvent } from "react";
import { SectionHeading } from "../../../../shared/components/SectionHeading";
import { attendancePercent, daysInMonth, daysPresentError, formatPercent, monthKey, monthLabel, parseMonthKey, recentMonths, schoolDaysError, wholeNumber, type MonthRef } from "../../../../shared/lib/attendance";
import { PERIOD_LABELS, otherPeriod, periodOf, type GradingPeriod } from "../../../../shared/lib/officialGrades";
import { Button } from "../../../../shared/ui/Button";
import { Card } from "../../../../shared/ui/Card";
import { Field, Input, Select } from "../../../../shared/ui/Field";
import { useToast } from "../../../../shared/ui/toast/useToast";
import { useInstructorActions } from "../../api/actions";
import { PeriodOptions } from "../../components/GradeSetupFields";
import type { ClassTabProps } from "./shared";

interface Draft {
  key: string;
  schoolDays: string;
  days: Record<string, string>;
}

type Errors = { schoolDays?: string; days: Record<string, string> };

/**
 * Monthly attendance (D-035): school days for the month and each student's
 * days present, saved together. It is 10% of the official grade (D-109). Each record counts
 * toward Midterm or Finals; a month that covers both has one record for each (D-108).
 */
export function AttendanceTab({ store, room, content }: ClassTabProps) {
  const actions = useInstructorActions();
  const toast = useToast();
  const records = store.attendance.filter((item) => item.classroomId === room.id);
  // This month and the eleven before it, plus any older month already recorded.
  const [opened] = useState(() => Date.now());
  const months: MonthRef[] = [...recentMonths(opened)];
  for (const item of records) if (!months.some((m) => monthKey(m) === monthKey(item))) months.push({ year: item.year, month: item.month });
  months.sort((a, b) => b.year - a.year || b.month - a.month);

  const [selected, setSelected] = useState(() => monthKey(months[0]!));
  const ref = parseMonthKey(selected) ?? months[0]!;
  const inMonth = records.filter((item) => monthKey(item) === selected);
  // Null until the instructor picks one: then the month's own record decides (its later one when it has two).
  const [pickedPeriod, setPickedPeriod] = useState<GradingPeriod | "" | null>(null);
  const [moving, setMoving] = useState(false);
  const own = inMonth.find((item) => item.gradingPeriod === "finals") ?? inMonth[0];
  const period = pickedPeriod ?? own?.gradingPeriod ?? "";
  const forPeriod = period ? inMonth.find((item) => item.gradingPeriod === period) : undefined;
  const undecided = inMonth.find((item) => !item.gradingPeriod);
  // The month is saved only for the other term: either these are more days, or that record is in the wrong term.
  const misplaced = period && !forPeriod && !undecided ? inMonth.find((item) => item.gradingPeriod === otherPeriod(period)) : undefined;
  const saved = forPeriod ?? undecided ?? (moving ? misplaced : undefined);
  const otherDays = inMonth.filter((item) => item !== saved).reduce((sum, item) => sum + item.schoolDays, 0);
  const maxDays = daysInMonth(ref) - otherDays;
  const draftKey = `${selected}:${saved?.id ?? period}`;
  const fromSaved = (): Draft => ({
    key: draftKey,
    schoolDays: saved ? String(saved.schoolDays) : "",
    days: Object.fromEntries(content.students.map((student) => [student.id, saved?.daysPresent[student.id] !== undefined ? String(saved.daysPresent[student.id]) : ""])),
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Errors>({ days: {} });
  const [periodError, setPeriodError] = useState<string>();
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const current = draft?.key === draftKey ? draft : fromSaved();
  const schoolDays = schoolDaysError(current.schoolDays, ref, otherDays) ? null : wholeNumber(current.schoolDays);

  const edit = (change: (value: Draft) => Draft) => {
    setDraft(change(current));
    setSaveState("idle");
  };
  const reset = () => {
    setErrors({ days: {} });
    setPeriodError(undefined);
    setSaveState("idle");
  };
  const pickMonth = (key: string) => {
    setSelected(key);
    setPickedPeriod(null);
    setMoving(false);
    setDraft(null);
    reset();
  };
  const pickPeriod = (next: GradingPeriod | "") => {
    // Days typed before the first save stay for whichever term is chosen; a saved record brings its own.
    if (draft && !inMonth.length) setDraft({ ...current, key: `${selected}:${next}` });
    setPickedPeriod(next);
    setMoving(false);
    reset();
  };
  const moveWholeMonth = (move: boolean) => {
    setMoving(move);
    setDraft(null);
    reset();
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const found: Errors = { schoolDays: schoolDaysError(current.schoolDays, ref, otherDays), days: {} };
    const entries: Array<{ studentId: string; daysPresent: number }> = [];
    for (const student of content.students) {
      const text = current.days[student.id] ?? "";
      const problem = daysPresentError(text, schoolDays) ?? (text.trim() === "" && saved?.daysPresent[student.id] !== undefined ? `Enter days present from 0 to ${schoolDays ?? daysInMonth(ref)}.` : undefined);
      if (problem) found.days[student.id] = problem;
      else if (text.trim() !== "") entries.push({ studentId: student.id, daysPresent: Number(text) });
    }
    setErrors(found);
    if (found.schoolDays || Object.keys(found.days).length || schoolDays === null) {
      setSaveState("idle");
      return;
    }
    setSaveState("saving");
    const result = await actions.saveAttendance(room.id, ref.year, ref.month, {
      schoolDays,
      entries,
      ...(period ? { gradingPeriod: period } : {}),
      ...(moving && misplaced ? { recordId: misplaced.id } : {}),
    });
    if (result.ok) {
      setDraft(null);
      setMoving(false);
      setPeriodError(undefined);
      setSaveState("saved");
      return;
    }
    // Map the server's field errors ("entries[2].daysPresent") back to the rows that were sent.
    const server: Errors = { schoolDays: result.fieldErrors?.schoolDays?.[0], days: {} };
    entries.forEach((entry, index) => {
      const message = result.fieldErrors?.[`entries[${index}].daysPresent`]?.[0] ?? result.fieldErrors?.[`entries[${index}].studentId`]?.[0];
      if (message) server.days[entry.studentId] = message;
    });
    setErrors(server);
    setPeriodError(result.fieldErrors?.gradingPeriod?.[0]);
    setSaveState("idle");
    toast.show({ title: "Could not save attendance", description: result.message, tone: "danger" });
  };

  const label = monthLabel(ref);
  return (
    <form noValidate onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <SectionHeading title="Attendance" />
        <p className="m-0 text-body text-muted">Monthly totals: attendance is days present ÷ school days. It is 10% of the official grade of its grading period.</p>
      </div>
      <Card className="grid grid-cols-1 gap-4 p-5 @xl:grid-cols-2">
        <Field label="Month">
          <Select value={selected} onChange={(event) => pickMonth(event.target.value)}>
            {months.map((item) => (
              <option key={monthKey(item)} value={monthKey(item)}>
                {monthLabel(item)}{records.some((record) => monthKey(record) === monthKey(item)) ? " · recorded" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Grading period" hint="The term these days count toward." error={periodError}>
          <Select value={period} onChange={(event) => pickPeriod(periodOf(event.target.value))}>
            <PeriodOptions unset={!inMonth.some((item) => item.gradingPeriod)} />
          </Select>
        </Field>
        {misplaced && period && (
          <div className="flex flex-col gap-1 rounded-control border border-line bg-canvas p-3 text-body @xl:col-span-2">
            <p className="m-0">
              {label} is recorded for {PERIOD_LABELS[otherPeriod(period)]} ({misplaced.schoolDays} school {misplaced.schoolDays === 1 ? "day" : "days"}).{" "}
              {moving ? `Saving moves that record to ${PERIOD_LABELS[period]}.` : `Enter only the days that count toward ${PERIOD_LABELS[period]}.`}
            </p>
            <label className="flex min-h-touch cursor-pointer items-center gap-3">
              <input type="checkbox" checked={moving} onChange={(event) => moveWholeMonth(event.target.checked)} className="size-5 shrink-0 accent-primary-600" />
              <span>The whole month belongs to {PERIOD_LABELS[period]}</span>
            </label>
          </div>
        )}
        <Field label="School days" hint={`1 to ${maxDays} in ${label}${otherDays ? `, besides the ${otherDays} already recorded` : ""}`} error={errors.schoolDays}>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={maxDays}
            value={current.schoolDays}
            onChange={(event) => edit((value) => ({ ...value, schoolDays: event.target.value }))}
          />
        </Field>
      </Card>

      {content.students.length ? (
        <div role="region" aria-labelledby="attendance-caption" tabIndex={0} className="overflow-x-auto rounded-card border border-line bg-surface focus-visible:outline-3 focus-visible:outline-focus">
          <table className="w-full min-w-[30rem] border-collapse text-left font-sans text-body">
            <caption id="attendance-caption" className="px-4 pt-3 text-left font-semibold">Days present · {label}{period ? ` · ${PERIOD_LABELS[period]}` : ""}</caption>
            <thead className="text-muted">
              <tr>{["Student", "Days present", "Attendance"].map((heading) => <th key={heading} scope="col" className="px-4 py-3 font-medium">{heading}</th>)}</tr>
            </thead>
            <tbody>
              {content.students.map((student) => {
                const name = `${student.firstName} ${student.lastName}`;
                const text = current.days[student.id] ?? "";
                const days = wholeNumber(text);
                const percent = days !== null && schoolDays !== null && days <= schoolDays ? attendancePercent(days, schoolDays) : null;
                const error = errors.days[student.id];
                const errorId = `attendance-error-${student.id}`;
                return (
                  <tr key={student.id} className="border-t border-line align-top">
                    <th scope="row" className="px-4 py-3 font-semibold">{name}</th>
                    <td className="px-4 py-2">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={schoolDays ?? undefined}
                        aria-label={`Days present, ${name}`}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? errorId : undefined}
                        value={text}
                        onChange={(event) => edit((value) => ({ ...value, days: { ...value.days, [student.id]: event.target.value } }))}
                        className="min-h-touch w-28 rounded-control border border-line-strong bg-surface px-3 font-sans text-body-lg text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus aria-invalid:border-danger"
                      />
                      {error && <p id={errorId} className="m-0 mt-1 text-body text-danger">{error}</p>}
                    </td>
                    <td className="px-4 py-3">{text.trim() === "" ? "Not recorded" : formatPercent(percent)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="m-0 rounded-card border border-dashed border-line-strong p-4 text-body text-muted">No students are on this class list yet.</p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={saveState === "saving"} disabled={!content.students.length}>Save attendance</Button>
        <p role="status" className="m-0 min-h-6 text-body text-muted">{saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}</p>
      </div>
    </form>
  );
}
