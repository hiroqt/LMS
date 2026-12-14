import { ChevronRight, FolderTree, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { SectionHeading } from "../../../../shared/components/SectionHeading";
import { moduleTree } from "../../../../shared/lib/moduleTree";
import { Button } from "../../../../shared/ui/Button";
import { Dialog, DialogClose, DialogContent } from "../../../../shared/ui/Dialog";
import { EmptyState } from "../../../../shared/ui/EmptyState";
import { Field, Input } from "../../../../shared/ui/Field";
import { useToast } from "../../../../shared/ui/toast/useToast";
import { useInstructorActions } from "../../api/actions";
import { instructorPaths } from "../../paths";
import type { ClassTabProps } from "./shared";

/**
 * The class's top-level modules as buttons; each opens the module on its own
 * page (matching the student Modules tab), without showing contents inline.
 * A class starts with no module: the instructor adds the first one here (D-104).
 */
export function ModulesTab({ room, content }: ClassTabProps) {
  const navigate = useNavigate();
  const actions = useInstructorActions();
  const toast = useToast();
  const tree = moduleTree(content.modules);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [titleError, setTitleError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const openAdd = () => {
    setTitle("");
    setTitleError(undefined);
    setAdding(true);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const text = title.trim();
    if (!text) return setTitleError("Enter a title.");
    setSaving(true);
    const result = await actions.createModule(room.id, text);
    setSaving(false);
    if (!result.ok) {
      setTitleError(result.fieldErrors?.title?.[0]);
      toast.show({ title: "Could not add the module", description: result.message, tone: "danger" });
      return;
    }
    toast.show({ title: "Module added", description: text, tone: "success" });
    setAdding(false);
  };

  const addButton = (
    <Button variant={tree.length ? "secondary" : "primary"} icon={<Plus aria-hidden className="size-4" />} onClick={openAdd}>
      Add module
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading
        title="Modules"
        description="Select a module to view or add assignments, assessments, and materials."
        count={tree.length}
        action={tree.length ? addButton : undefined}
      />
      {tree.length ? (
        <ul aria-label="Modules" className="m-0 flex list-none flex-col gap-3 p-0">
          {tree.map(({ module }) => (
            <li key={module.id}>
              <button
                type="button"
                onClick={() => navigate(instructorPaths.module(room.id, module.id), { state: { fromModules: true } })}
                className="group flex min-h-27 w-full items-center gap-4 rounded-card border border-line bg-surface p-4 text-left font-sans text-ink transition-colors hover:border-primary-300 hover:bg-primary-50 focus-visible:outline-3 focus-visible:outline-focus motion-reduce:transition-none"
              >
                <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-control bg-primary-100 text-primary-700">
                  <FolderTree className="size-5" />
                </span>
                <strong className="min-w-0 flex-1 text-card-title font-semibold">{module.title}</strong>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-muted group-hover:text-ink" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<FolderTree />}
          title="No modules yet"
          description="Add a module to start posting materials, assignments, and assessments. Students see a module once it has something in it."
          action={addButton}
        />
      )}

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent title="Add a module" description="Modules group a class's materials, assignments, and assessments.">
          <form onSubmit={save} noValidate className="flex flex-col gap-4">
            <Field label="Module title" required error={titleError}>
              <Input value={title} maxLength={250} onChange={(event) => setTitle(event.target.value)} />
            </Field>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <DialogClose asChild>
                <Button variant="secondary">Cancel</Button>
              </DialogClose>
              <Button type="submit" loading={saving} loadingLabel="Saving…">Add module</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
