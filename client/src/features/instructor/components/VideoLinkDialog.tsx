import { useState, type FormEvent } from "react";
import { YOUTUBE_LINK_MAX, YOUTUBE_REFUSAL, youtubeId } from "../../../shared/lib/youtube";
import { Button } from "../../../shared/ui/Button";
import { Dialog, DialogContent } from "../../../shared/ui/Dialog";
import { Field, Input } from "../../../shared/ui/Field";

/**
 * Adds or changes a material's YouTube video (D-101). The link is checked here with the server's
 * rule; a refusal from the server shows on the field too. Mounted only while open, so it starts
 * from the material's current link each time.
 */
export function VideoLinkDialog({
  initial,
  onOpenChange,
  onSave,
}: {
  initial: string;
  onOpenChange: (open: boolean) => void;
  onSave: (link: string) => Promise<{ ok: boolean; fieldErrors?: Record<string, string[]> }>;
}) {
  const [link, setLink] = useState(initial);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!youtubeId(link)) {
      setError(YOUTUBE_REFUSAL);
      return;
    }
    setSaving(true);
    const result = await onSave(link.trim());
    setSaving(false);
    if (result.ok) onOpenChange(false);
    else if (result.fieldErrors?.videoUrl?.[0]) setError(result.fieldErrors.videoUrl[0]);
  };

  return (
    <Dialog open onOpenChange={(open) => !saving && onOpenChange(open)}>
      <DialogContent
        title="YouTube video link"
        description="Students play the video on the material page."
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="material-video-form" loading={saving}>
              Save link
            </Button>
          </>
        }
      >
        <form id="material-video-form" noValidate onSubmit={submit} className="flex flex-col gap-3">
          <Field label="YouTube video link" hint="A youtube.com or youtu.be link to one video." error={error}>
            <Input
              autoFocus
              type="url"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={YOUTUBE_LINK_MAX}
              value={link}
              onChange={(event) => {
                setLink(event.target.value);
                if (error) setError(undefined);
              }}
            />
          </Field>
        </form>
      </DialogContent>
    </Dialog>
  );
}
