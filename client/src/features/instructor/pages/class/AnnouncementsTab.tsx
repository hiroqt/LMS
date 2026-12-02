import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { pinToBoard } from "../../../../shared/assets/illustrations";
import { SectionHeading } from "../../../../shared/components/SectionHeading";
import { formatDue } from "../../../../shared/lib/format";
import { Button } from "../../../../shared/ui/Button";
import { Card } from "../../../../shared/ui/Card";
import { EmptyState } from "../../../../shared/ui/EmptyState";
import { Field, Input, Textarea } from "../../../../shared/ui/Field";
import { useToast } from "../../../../shared/ui/toast/useToast";
import { useInstructorActions } from "../../api/actions";
import { classroomsOf, subjectOf } from "../../api/selectors";
import type { ClassTabProps } from "./shared";

const TITLE_MAX = 120;
const MESSAGE_MAX = 1200;

export interface AnnouncementsProps extends ClassTabProps {
  /** Opened from Create › Announcement (D-084): the form is open from the start. */
  startOpen?: boolean;
  /** Called when the form closes, posted or cancelled. */
  onClosed?: () => void;
}

/** The class's announcements, newest first, and the form to post one (in Stream since D-084). */
export function AnnouncementsTab({ store, room, instructor, content, startOpen = false, onClosed }: AnnouncementsProps) {
  const toast = useToast();
  const [open, setOpen] = useState(startOpen);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState<{ title?: string; message?: string; classes?: string }>({});
  const list = [...content.announcements].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // Post to (D-078): this class first, then the instructor's other current classes.
  const classes = [room, ...classroomsOf(store, instructor.id).filter((item) => item.id !== room.id)];
  const [targets, setTargets] = useState<string[]>([room.id]);
  const toggle = (id: string, on: boolean) => setTargets((current) => (on ? [...current, id] : current.filter((item) => item !== id)));

  const actions = useInstructorActions();
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const chosen = classes.filter((item) => targets.includes(item.id)).map((item) => item.id);
    const next = {
      title: title.trim() ? undefined : "Enter a title.",
      message: message.trim() ? undefined : "Enter a message for your students.",
      classes: chosen.length ? undefined : "Choose at least one class.",
    };
    setErrors(next);
    if (next.title || next.message || next.classes) return;
    setSaving(true);
    const [only] = chosen;
    const result = chosen.length === 1 && only ? await actions.publishAnnouncement(only, { title, message }) : await actions.publishAnnouncementTo(chosen, { title, message });
    setSaving(false);
    if (!result.ok) {
      setErrors({ title: result.fieldErrors?.title?.[0], message: result.fieldErrors?.message?.[0], classes: result.fieldErrors?.classIds?.[0] });
      toast.show({ title: "Could not post the announcement", description: result.message, tone: "danger" });
      return;
    }
    toast.show({
      title: chosen.length === 1 ? "Announcement posted" : `Posted to ${chosen.length} classes`,
      description: chosen.length === 1 ? "Students see it in their class stream." : "Students see it in each class’s stream.",
      tone: "success",
    });
    setTitle("");
    setMessage("");
    setTargets([room.id]);
    setOpen(false);
    onClosed?.();
  };

  const label = (item: (typeof classes)[number]) => {
    const subject = subjectOf(store, item);
    return [subject?.code, subject?.title, item.section].filter(Boolean).join(" · ");
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeading title="Announcements" count={content.announcements.length} />
        {!open && <Button onClick={() => setOpen(true)} icon={<Plus aria-hidden className="size-4" />}>New announcement</Button>}
      </div>
      {open && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5">
          <h3 className="m-0 font-sans text-card-title font-semibold">New class announcement</h3>
          <Field label="Title" required error={errors.title} hint={`${title.length} / ${TITLE_MAX} characters`}>
            <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={TITLE_MAX} placeholder="Announcement title" />
          </Field>
          <Field label="Message" required error={errors.message} hint={`${message.length} / ${MESSAGE_MAX} characters`}>
            <Textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={MESSAGE_MAX} rows={4} placeholder="Write an update for your students" />
          </Field>
          {classes.length > 1 && (
            <fieldset aria-describedby={errors.classes ? "announce-classes-hint announce-classes-error" : "announce-classes-hint"} className="m-0 flex flex-col gap-1 border-0 p-0">
              <legend className="mb-1 p-0 text-body font-medium text-ink">Post to</legend>
              <p id="announce-classes-hint" className="m-0 mb-1 text-body text-muted">Each class you tick gets its own copy.</p>
              <div className="mb-1 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setTargets(classes.map((item) => item.id))}>Select all</Button>
                <Button variant="secondary" onClick={() => setTargets([])}>Clear</Button>
              </div>
              {classes.map((item) => (
                <label key={item.id} className="flex min-h-touch cursor-pointer items-center gap-3 rounded-control px-1 hover:bg-primary-50">
                  <input type="checkbox" checked={targets.includes(item.id)} onChange={(event) => toggle(item.id, event.target.checked)} className="size-5 shrink-0 accent-primary-700" />
                  <span className="text-body">{label(item)}{item.id === room.id && <span className="text-muted"> (this class)</span>}</span>
                </label>
              ))}
              {errors.classes && <p id="announce-classes-error" className="m-0 text-body text-danger">{errors.classes}</p>}
            </fieldset>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => { setOpen(false); setErrors({}); setTargets([room.id]); onClosed?.(); }}>Cancel</Button>
            <Button type="submit" loading={saving} loadingLabel="Posting">{targets.length > 1 ? `Post to ${targets.length} classes` : "Post announcement"}</Button>
          </div>
        </form>
      )}
      {list.length ? (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {list.map((item) => (
            <li key={item.id}>
              <Card className="flex flex-col gap-1 p-5">
                <h3 className="m-0 font-sans text-card-title font-semibold">{item.title}</h3>
                <p className="m-0 text-body whitespace-pre-line">{item.message}</p>
                <p className="m-0 text-body text-muted">{instructor.firstName} {instructor.lastName} · {formatDue(item.createdAt)}</p>
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        !open && <EmptyState illustration={pinToBoard} title="No announcements yet." description="Post an update and it appears in your students’ class stream." />
      )}
    </div>
  );
}
