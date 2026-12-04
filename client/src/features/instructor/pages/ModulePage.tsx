import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, ClipboardList, FileText, FolderTree, GraduationCap, MoveRight, Pencil, Plus } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import { BackLink } from "../../../shared/components/BackLink";
import { PageHeader } from "../../../shared/layout/PageHeader";
import { moduleChoices, moduleTree, reorderSiblings } from "../../../shared/lib/moduleTree";
import { Badge } from "../../../shared/ui/Badge";
import { Button } from "../../../shared/ui/Button";
import { Card } from "../../../shared/ui/Card";
import { Dialog, DialogClose, DialogContent } from "../../../shared/ui/Dialog";
import { Field, Input, Select } from "../../../shared/ui/Field";
import { IconButton } from "../../../shared/ui/IconButton";
import { useToast } from "../../../shared/ui/toast/useToast";
import { useInstructorActions } from "../api/actions";
import { classContent, classMark, contentByModule, subjectOf, type ModuleItem } from "../api/selectors";
import type { Module } from "../api/types";
import { moduleOriginState } from "../hooks/useModuleOrigin";
import { useInstructorWorkspace } from "../hooks/useInstructorWorkspace";
import { instructorPaths } from "../paths";

type Editing = { mode: "add"; parent: Module } | { mode: "rename"; module: Module };
type ColumnCategory = "Assessments" | "Assignments" | "Materials";

const CATEGORIES: ReadonlyArray<{ category: ColumnCategory; kind: ModuleItem["kind"]; icon: typeof FileText }> = [
  { category: "Assessments", kind: "exam", icon: GraduationCap },
  { category: "Assignments", kind: "activity", icon: ClipboardList },
  { category: "Materials", kind: "material", icon: FileText },
];

const iconForKind: Record<ModuleItem["kind"], typeof FileText> = {
  exam: GraduationCap,
  activity: ClipboardList,
  material: FileText,
};

function EntryList({ label, entries, onMove, onOpen }: { label: string; entries: ModuleItem[]; onMove: (item: ModuleItem) => void; onOpen: (item: ModuleItem) => void }) {
  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col gap-2 p-0">
      {entries.map((item) => (
        <li key={`${item.kind}-${item.id}`} className="flex items-center gap-2 rounded-control border border-line bg-surface p-1 font-sans transition-colors hover:border-primary-300 hover:bg-primary-50">
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="flex min-h-touch min-w-0 flex-1 flex-col justify-center rounded-control p-2 text-left font-sans text-ink focus-visible:outline-3 focus-visible:outline-focus"
          >
            <strong className="text-body font-semibold">{item.title}</strong>
            <span className="text-body text-muted">{item.label}</span>
          </button>
          {item.archived && <Badge className="shrink-0">Archived</Badge>}
          <IconButton label={`Move ${item.title}`} onClick={() => onMove(item)}>
            <MoveRight />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}

/** A column: the module's own items first, then one headed group per submodule that has some (D-073). */
function Column({
  category,
  icon: Icon,
  sections,
  onAdd,
  onMove,
  onOpen,
}: {
  category: ColumnCategory;
  icon: typeof FileText;
  sections: Array<{ submodule?: Module; entries: ModuleItem[] }>;
  onAdd: () => void;
  onMove: (item: ModuleItem) => void;
  onOpen: (item: ModuleItem) => void;
}) {
  const total = sections.reduce((sum, section) => sum + section.entries.length, 0);
  const headingId = `module-${category.toLowerCase()}`;
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-4">
      <section aria-labelledby={headingId} className="flex flex-1 flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id={headingId} className="m-0 flex items-center gap-2 font-sans text-card-title font-semibold text-ink">
            <Icon aria-hidden className="size-5 shrink-0 text-primary-700" />
            {category} <span className="font-normal text-muted">· {total}</span>
          </h2>
          <Button variant="secondary" icon={<Plus aria-hidden className="size-4" />} aria-label={`Add ${category.toLowerCase().slice(0, -1)}`} onClick={onAdd}>
            Add
          </Button>
        </div>
        {sections.length ? (
          sections.map(({ submodule, entries }) =>
            submodule ? (
              <div key={submodule.id} className="flex flex-col gap-2">
                <h3 className="m-0 flex items-center gap-2 font-sans text-body font-semibold text-ink">
                  <FolderTree aria-hidden className="size-4 shrink-0 text-primary-700" />
                  {submodule.title}
                </h3>
                <EntryList label={`${category} in ${submodule.title}`} entries={entries} onMove={onMove} onOpen={onOpen} />
              </div>
            ) : (
              <EntryList key="module" label={category} entries={entries} onMove={onMove} onOpen={onOpen} />
            ),
          )
        ) : (
          <p className="m-0 rounded-control border border-dashed border-line-strong p-3 text-body text-muted">No {category.toLowerCase()} in this module.</p>
        )}
      </section>
    </Card>
  );
}

/** One submodule: only its title until opened, then what it holds plus reorder/rename controls. */
function SubmoduleTile({
  sub,
  entries,
  index,
  total,
  reordering,
  onReorder,
  onRename,
  onOpen,
}: {
  sub: Module;
  entries: ModuleItem[];
  index: number;
  total: number;
  reordering: boolean;
  onReorder: (direction: -1 | 1) => void;
  onRename: () => void;
  onOpen: (item: ModuleItem) => void;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <li className="flex flex-col rounded-control border border-line">
      <div className="flex items-center gap-1 pr-1">
        <h3 className="m-0 min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
            className="flex min-h-touch w-full items-center gap-2 rounded-control px-3 py-2 text-left font-sans text-body font-semibold text-ink hover:bg-primary-50 focus-visible:outline-3 focus-visible:outline-focus"
          >
            <span className="min-w-0 flex-1">{sub.title}</span>
            {open ? <ChevronUp aria-hidden className="size-5 shrink-0 text-muted" /> : <ChevronDown aria-hidden className="size-5 shrink-0 text-muted" />}
          </button>
        </h3>
        <IconButton label={`Move ${sub.title} up`} disabled={index === 0 || reordering} onClick={() => onReorder(-1)}>
          <ArrowUp />
        </IconButton>
        <IconButton label={`Move ${sub.title} down`} disabled={index === total - 1 || reordering} onClick={() => onReorder(1)}>
          <ArrowDown />
        </IconButton>
        <IconButton label={`Rename ${sub.title}`} onClick={onRename}>
          <Pencil />
        </IconButton>
      </div>
      <div id={panelId} hidden={!open} className="px-3 pb-3">
        {entries.length ? (
          <ul aria-label={`Items in ${sub.title}`} className="m-0 flex list-none flex-col gap-1 p-0">
            {entries.map((item) => {
              const Icon = iconForKind[item.kind];
              return (
                <li key={`${item.kind}-${item.id}`}>
                  <button
                    type="button"
                    onClick={() => onOpen(item)}
                    className="flex min-h-touch w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-left font-sans text-ink hover:bg-primary-50 focus-visible:outline-3 focus-visible:outline-focus"
                  >
                    <Icon aria-hidden className="size-4 shrink-0 text-primary-700" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-body font-medium">{item.title}</span>
                      <span className="text-body text-muted">{item.label}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="m-0 px-2 text-body text-muted">Nothing posted yet</p>
        )}
      </div>
    </li>
  );
}

/**
 * One top-level module of a class on its own page: columns by content type
 * (Assessments, Assignments, Materials) plus collapsible submodules, matching
 * the student ModulePage format (D-073) with instructor management actions.
 */
export default function ModulePage() {
  const { classId = "", moduleId = "" } = useParams();
  const navigate = useNavigate();
  const fromModules = (useLocation().state as { fromModules?: boolean } | null)?.fromModules === true;
  const toast = useToast();
  const actions = useInstructorActions();
  const { store, rooms } = useInstructorWorkspace();

  const [editing, setEditing] = useState<Editing | null>(null);
  const [title, setTitle] = useState("");
  const [titleError, setTitleError] = useState<string>();
  const [moving, setMoving] = useState<ModuleItem | null>(null);
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);
  const [reordering, setReordering] = useState<string | null>(null);

  const room = rooms.find((item) => item.id === classId);
  if (!room) return <Navigate to={instructorPaths.classes()} replace />;

  const subject = subjectOf(store, room);
  const content = classContent(store, room.id);
  const tree = moduleTree(content.modules);
  const entry = tree.find((item) => item.module.id === moduleId);
  if (!entry) return <Navigate to={instructorPaths.classPage(room.id, "Modules")} replace />;

  const { module, submodules } = entry;
  const placed = contentByModule(content);
  const choices = moduleChoices(content.modules);
  const moduleItems = placed.get(module.id) ?? [];
  const total = moduleItems.length + submodules.reduce((sum, sub) => sum + (placed.get(sub.id)?.length ?? 0), 0);

  const places: Array<{ submodule?: Module; entries: ModuleItem[] }> = [
    { entries: moduleItems },
    ...submodules.map((sub) => ({ submodule: sub, entries: placed.get(sub.id) ?? [] })),
  ];

  const openItem = (item: ModuleItem) => {
    const state = moduleOriginState(module);
    if (item.kind === "material") navigate(instructorPaths.material(room.id, item.id), { state });
    else if (item.kind === "activity") navigate(instructorPaths.assignmentGrading(room.id, item.id), { state });
    else navigate(instructorPaths.examGrading(room.id, item.id), { state });
  };

  const addItem = (kind: ModuleItem["kind"]) => {
    const state = moduleOriginState(module);
    if (kind === "material") navigate(instructorPaths.materialNew(room.id, module.id), { state });
    else if (kind === "activity") navigate(instructorPaths.assignmentNew(room.id), { state });
    else navigate(instructorPaths.assessmentNew(room.id), { state });
  };

  const openEdit = (next: Editing) => {
    setEditing(next);
    setTitle(next.mode === "rename" ? next.module.title : "");
    setTitleError(undefined);
  };

  const saveTitle = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || saving) return;
    const text = title.trim();
    if (!text) return setTitleError("Enter a title.");
    setSaving(true);
    const result = editing.mode === "add" ? await actions.createSubmodule(room.id, editing.parent.id, text) : await actions.renameModule(room.id, editing.module.id, text);
    setSaving(false);
    if (!result.ok) {
      setTitleError(result.fieldErrors?.title?.[0] ?? result.fieldErrors?.parentModuleId?.[0]);
      toast.show({ title: editing.mode === "add" ? "Could not add the submodule" : "Could not rename the submodule", description: result.message, tone: "danger" });
      return;
    }
    toast.show({ title: editing.mode === "add" ? "Submodule added" : "Submodule renamed", description: text, tone: "success" });
    setEditing(null);
  };

  const reorder = async (siblings: Module[], candidate: Module, direction: -1 | 1) => {
    const changes = reorderSiblings(siblings, candidate.id, direction);
    if (!changes.length || reordering) return;
    setReordering(candidate.id);
    const result = await actions.reorderModules(room.id, changes);
    setReordering(null);
    toast.show(result.ok ? { title: `Moved ${candidate.title} ${direction < 0 ? "up" : "down"}`, tone: "success" } : { title: "Could not reorder", description: result.message, tone: "danger" });
  };

  const openMove = (item: ModuleItem) => {
    setMoving(item);
    setTarget(choices.find((choice) => placed.get(choice.id)?.some((candidate) => candidate.kind === item.kind && candidate.id === item.id))?.id ?? choices[0]?.id ?? "");
  };

  const saveMove = async (event: FormEvent) => {
    event.preventDefault();
    if (!moving || saving) return;
    setSaving(true);
    const result = await actions.moveContent(room.id, moving, target);
    setSaving(false);
    const where = choices.find((choice) => choice.id === target)?.label ?? "";
    toast.show(result.ok ? { title: `Moved ${moving.title}`, description: `Now in ${where}`, tone: "success" } : { title: "Could not move", description: result.message, tone: "danger" });
    if (result.ok) setMoving(null);
  };

  return (
    <div className="flex flex-col gap-4">
      <BackLink label="Back to modules" onBack={() => (fromModules ? navigate(-1) : navigate(instructorPaths.classPage(room.id, "Modules")))} />
      <PageHeader
        title={module.title}
        description={`${classMark(subject)} · ${subject?.title ?? "Classroom"} · ${total} ${total === 1 ? "item" : "items"}`}
        actions={
          <Button variant="secondary" icon={<Plus aria-hidden className="size-4" />} aria-label={`Add submodule to ${module.title}`} onClick={() => openEdit({ mode: "add", parent: module })}>
            Add submodule
          </Button>
        }
      />

      {submodules.length > 0 && (
        <Card className="flex flex-col gap-3 p-4">
          <section aria-labelledby="module-submodules" className="flex flex-col gap-3">
            <h2 id="module-submodules" className="m-0 flex items-center gap-2 font-sans text-card-title font-semibold text-ink">
              <FolderTree aria-hidden className="size-5 shrink-0 text-primary-700" />
              Submodules <span className="font-normal text-muted">· {submodules.length}</span>
            </h2>
            <ul aria-label={`Submodules of ${module.title}`} className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] items-start gap-2 p-0">
              {submodules.map((sub, index) => (
                <SubmoduleTile
                  key={sub.id}
                  sub={sub}
                  entries={placed.get(sub.id) ?? []}
                  index={index}
                  total={submodules.length}
                  reordering={Boolean(reordering)}
                  onReorder={(direction) => reorder(submodules, sub, direction)}
                  onRename={() => openEdit({ mode: "rename", module: sub })}
                  onOpen={openItem}
                />
              ))}
            </ul>
          </section>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 sm:gap-4 @xl:grid-cols-3">
        {CATEGORIES.map(({ category, kind, icon }) => {
          const sections = places
            .map((place) => ({ ...place, entries: place.entries.filter((item) => item.kind === kind) }))
            .filter((place) => place.entries.length > 0);
          return <Column key={category} category={category} icon={icon} sections={sections} onAdd={() => addItem(kind)} onMove={openMove} onOpen={openItem} />;
        })}
      </div>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        {editing && (
          <DialogContent
            title={editing.mode === "add" ? `Add a submodule to ${editing.parent.title}` : `Rename ${editing.module.title}`}
            description={editing.mode === "add" ? "Submodules sit one level under a module." : undefined}
          >
            <form onSubmit={saveTitle} noValidate className="flex flex-col gap-4">
              <Field label="Submodule title" required error={titleError}>
                <Input value={title} maxLength={250} onChange={(event) => setTitle(event.target.value)} />
              </Field>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <DialogClose asChild>
                  <Button variant="secondary">Cancel</Button>
                </DialogClose>
                <Button type="submit" loading={saving} loadingLabel="Saving…">
                  {editing.mode === "add" ? "Add submodule" : "Save name"}
                </Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={Boolean(moving)} onOpenChange={(open) => !open && setMoving(null)}>
        {moving && (
          <DialogContent title={`Move ${moving.title}`} description="Choose the module or submodule it belongs to.">
            <form onSubmit={saveMove} noValidate className="flex flex-col gap-4">
              <Field label="Module or submodule">
                <Select value={target} onChange={(event) => setTarget(event.target.value)}>
                  {choices.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {choice.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <DialogClose asChild>
                  <Button variant="secondary">Cancel</Button>
                </DialogClose>
                <Button type="submit" loading={saving} loadingLabel="Moving…">
                  Move here
                </Button>
              </div>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
