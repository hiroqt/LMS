import { useState, type FormEvent } from "react";
import { SectionHeading } from "../../../../shared/components/SectionHeading";
import { PERIOD_LABELS, characterScoreError, type GradingPeriod } from "../../../../shared/lib/officialGrades";
import { Button } from "../../../../shared/ui/Button";
import { Card } from "../../../../shared/ui/Card";
import { Field, Select } from "../../../../shared/ui/Field";
import { useToast } from "../../../../shared/ui/toast/useToast";
import { useInstructorActions } from "../../api/actions";
import { PeriodOptions } from "../../components/GradeSetupFields";
import type { ClassTabProps } from "./shared";

/** Character scores (D-108): 0 to 100 for each student, once per grading period. Only the instructor sees them. */
export function CharacterTab({ store, room, content }: ClassTabProps) {
  const actions = useInstructorActions();
  const toast = useToast();
  const [period, setPeriod] = useState<GradingPeriod>("midterm");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const saved = new Map(store.characterScores.filter((item) => item.classroomId === room.id && item.gradingPeriod === period).map((item) => [item.studentId, item.score]));
  const textOf = (studentId: string) => draft[studentId] ?? (saved.has(studentId) ? String(saved.get(studentId)) : "");

  const pickPeriod = (next: GradingPeriod) => {
    setPeriod(next);
    setDraft({});
    setErrors({});
    setSaveState("idle");
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    // Only what changed is sent; emptying a saved score removes it.
    const entries: Array<{ studentId: string; score: number | null }> = [];
    for (const student of content.students) {
      const text = textOf(student.id);
      const problem = characterScoreError(text);
      const score = text.trim() === "" ? null : Number(text);
      if (problem) found[student.id] = problem;
      else if (score !== (saved.get(student.id) ?? null)) entries.push({ studentId: student.id, score });
    }
    setErrors(found);
    if (Object.keys(found).length) {
      setSaveState("idle");
      return;
    }
    setSaveState("saving");
    const result = await actions.saveCharacterScores(room.id, period, entries);
    if (result.ok) {
      setDraft({});
      setSaveState("saved");
      return;
    }
    const server: Record<string, string> = {};
    entries.forEach((entry, index) => {
      const message = result.fieldErrors?.[`entries[${index}].score`]?.[0] ?? result.fieldErrors?.[`entries[${index}].studentId`]?.[0];
      if (message) server[entry.studentId] = message;
    });
    setErrors(server);
    setSaveState("idle");
    toast.show({ title: "Could not save the character scores", description: result.message, tone: "danger" });
  };

  return (
    <form noValidate onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <SectionHeading title="Character" />
        <p className="m-0 text-body text-muted">One score from 0 to 100 for each student and grading period. Students do not see these scores, and they are not counted in grades yet.</p>
      </div>
      <Card className="grid grid-cols-1 gap-4 p-5 @xl:grid-cols-2">
        <Field label="Grading period">
          <Select value={period} onChange={(event) => pickPeriod(event.target.value as GradingPeriod)}>
            <PeriodOptions unset={false} />
          </Select>
        </Field>
      </Card>
      {content.students.length ? (
        <div role="region" aria-labelledby="character-caption" tabIndex={0} className="overflow-x-auto rounded-card border border-line bg-surface focus-visible:outline-3 focus-visible:outline-focus">
          <table className="w-full border-collapse text-left font-sans text-body">
            <caption id="character-caption" className="px-4 pt-3 text-left font-semibold">Character scores · {PERIOD_LABELS[period]}</caption>
            <thead className="text-muted">
              <tr>{["Student", "Score"].map((heading) => <th key={heading} scope="col" className="px-4 py-3 font-medium">{heading}</th>)}</tr>
            </thead>
            <tbody>
              {content.students.map((student) => {
                const name = `${student.firstName} ${student.lastName}`;
                const error = errors[student.id];
                const errorId = `character-error-${student.id}`;
                return (
                  <tr key={student.id} className="border-t border-line align-top">
                    <th scope="row" className="px-4 py-3 font-semibold">{name}</th>
                    <td className="px-4 py-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Character score, ${name}`}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? errorId : undefined}
                        value={textOf(student.id)}
                        onChange={(event) => {
                          setDraft((current) => ({ ...current, [student.id]: event.target.value }));
                          setSaveState("idle");
                        }}
                        className="min-h-touch w-28 rounded-control border border-line-strong bg-surface px-3 font-sans text-body-lg text-ink focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus aria-invalid:border-danger"
                      />
                      {error && <p id={errorId} className="m-0 mt-1 text-body text-danger">{error}</p>}
                    </td>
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
        <Button type="submit" loading={saveState === "saving"} disabled={!content.students.length}>Save scores</Button>
        <p role="status" className="m-0 min-h-6 text-body text-muted">{saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : ""}</p>
      </div>
    </form>
  );
}
