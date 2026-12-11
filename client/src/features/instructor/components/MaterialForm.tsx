import { FileUp, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { formatBytes } from "../../../shared/api/assignments";
import { MATERIAL_ACCEPT, MATERIAL_TYPES_TEXT, materialFileRefusal } from "../../../shared/api/materials";
import { UploadProgress } from "../../../shared/components/files/UploadProgress";
import { moduleChoices } from "../../../shared/lib/moduleTree";
import { YOUTUBE_LINK_MAX, YOUTUBE_REFUSAL, youtubeId } from "../../../shared/lib/youtube";
import { Button } from "../../../shared/ui/Button";
import { Field, Input, Select, Textarea } from "../../../shared/ui/Field";
import { useToast } from "../../../shared/ui/toast/useToast";
import { useInstructorActions } from "../api/actions";
import type { ClassContent } from "../api/selectors";
import type { Classroom } from "../api/types";
import { RESOURCE_TYPES } from "../pages/class/classUtils";

type Errors = Record<string, string | undefined>;

/**
 * Shared inline/modal form to upload and publish a class material.
 */
export function MaterialForm({
  room,
  content,
  defaultModuleId,
  onDone,
  embedded = false,
}: {
  room: Classroom;
  content: ClassContent;
  defaultModuleId?: string;
  onDone: () => void;
  embedded?: boolean;
}) {
  const toast = useToast();
  const choices = moduleChoices(content.modules);
  const initialModule = defaultModuleId && choices.some((item) => item.id === defaultModuleId) ? defaultModuleId : choices[0]?.id ?? "";
  const [values, setValues] = useState<Record<string, string>>({ moduleId: initialModule, kind: "Study guide" });
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const set = (key: string) => (event: { target: { value: string } }) => setValues((current) => ({ ...current, [key]: event.target.value }));
  const v = (key: string) => values[key] ?? "";

  const actions = useInstructorActions();
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const upload = useRef<AbortController | null>(null);

  const pick = (picked: File | undefined, input: HTMLInputElement) => {
    if (!picked) return;
    const refusal = materialFileRefusal(picked);
    setErrors((current) => ({ ...current, file: refusal ?? undefined }));
    if (refusal) {
      input.value = "";
      return;
    }
    setFile(picked);
    if (!v("title")) setValues((current) => ({ ...current, title: picked.name.replace(/\.[^/.]+$/, "") }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const next: Errors = {
      title: v("title").trim() ? undefined : "Enter a title.",
      videoUrl: v("videoUrl").trim() && !youtubeId(v("videoUrl")) ? YOUTUBE_REFUSAL : undefined,
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    setSaving(true);
    if (file) {
      upload.current = new AbortController();
      setProgress(0);
    }
    const fields = { moduleId: v("moduleId"), title: v("title"), kind: v("kind"), description: v("description"), videoUrl: v("videoUrl").trim() };
    const result = await actions.createMaterial(room.id, fields, file ?? undefined, file ? { onProgress: setProgress, signal: upload.current?.signal } : undefined);
    setSaving(false);
    setProgress(null);
    upload.current = null;
    if (result.cancelled) return;
    if (!result.ok) {
      setErrors(Object.fromEntries(Object.entries(result.fieldErrors ?? {}).map(([field, messages]) => [field, messages[0]])));
      toast.show({ title: "Could not publish", description: result.message, tone: "danger" });
      return;
    }
    toast.show({ title: "Material published", description: v("title").trim(), tone: "success" });
    onDone();
  };

  const office = file ? /\.(docx?|pptx?|xlsx?)$/i.test(file.name) : false;
  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby={embedded ? undefined : "content-form-title"}
      className={embedded ? "flex flex-col gap-4" : "flex flex-col gap-4 rounded-card border border-primary-200 bg-surface p-5"}
    >
      {!embedded && (
        <div className="flex flex-col gap-1">
          <h3 id="content-form-title" className="m-0 font-sans text-section font-semibold">
            Upload class material
          </h3>
          <p className="m-0 text-body text-muted">This content will be shared with {room.section}.</p>
        </div>
      )}
      <Field label="Curriculum Unit / Module" hint="A module, or one of its submodules.">
        <Select value={v("moduleId")} onChange={set("moduleId")}>
          {choices.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Material title" required error={errors.title}>
        <Input value={v("title")} onChange={set("title")} />
      </Field>
      <Field label="Resource type">
        <Select value={v("kind")} onChange={set("kind")}>
          {RESOURCE_TYPES.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Description & Learning Objectives">
        <Textarea value={v("description")} onChange={set("description")} rows={3} />
      </Field>
      <Field label="YouTube video link" hint="Optional. A youtube.com or youtu.be link to one video; students play it in the LMS." error={errors.videoUrl}>
        <Input type="url" inputMode="url" autoComplete="off" spellCheck={false} maxLength={YOUTUBE_LINK_MAX} value={v("videoUrl")} onChange={set("videoUrl")} />
      </Field>
      <Field label="Attach file / document" hint={`${MATERIAL_TYPES_TEXT}, up to 25 MB. Students can preview it in the LMS.`} error={errors.file}>
        <Input
          type="file"
          accept={MATERIAL_ACCEPT}
          disabled={saving}
          className="py-2.5 file:mr-3 file:rounded-control file:border-0 file:bg-primary-100 file:px-3 file:py-1.5 file:font-sans file:text-body file:font-semibold file:text-primary-700"
          onChange={(event) => pick(event.target.files?.[0], event.target)}
        />
      </Field>
      {file && progress === null && (
        <p className="m-0 flex items-center gap-2 rounded-control bg-canvas p-2 text-body">
          <FileUp aria-hidden className="size-4 shrink-0 text-primary-700" />
          <span className="min-w-0 flex-1 break-words">
            {file.name} ({formatBytes(file.size)})
          </span>
          <button
            type="button"
            aria-label={`Remove ${file.name}`}
            onClick={() => setFile(null)}
            className="grid size-touch shrink-0 place-items-center rounded-control border-0 bg-transparent text-muted hover:text-ink focus-visible:outline-3 focus-visible:outline-focus"
          >
            <X aria-hidden className="size-4" />
          </button>
        </p>
      )}
      {file && progress !== null && (
        <UploadProgress name={file.name} fraction={progress} finishing={office ? "Checking the file and making its preview" : "Checking the file"} onCancel={() => upload.current?.abort()} />
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" disabled={saving} onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={saving}>
          Save and publish
        </Button>
      </div>
    </form>
  );
}
