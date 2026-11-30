import { ArrowLeft, Check, ChevronRight, Folder, FolderInput, FolderPlus, MoreVertical, Pencil, Plus, Trash2, X } from "lucide-react";
import { useContext, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { fileKindLabel, formatBytes } from "../../../shared/api/assignments";
import { folderFiles } from "../../../shared/assets/illustrations";
import { FileTypeIcon } from "../../../shared/components/files/FileTypeIcon";
import { IconTile, RowList } from "../../../shared/components/ListRow";
import { cn } from "../../../shared/lib/cn";
import { Button } from "../../../shared/ui/Button";
import { Dialog, DialogContent } from "../../../shared/ui/Dialog";
import { EmptyState } from "../../../shared/ui/EmptyState";
import { Field, Input } from "../../../shared/ui/Field";
import { IconButton } from "../../../shared/ui/IconButton";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "../../../shared/ui/Menu";
import { ToastContext } from "../../../shared/ui/toast/toastContext";
import { groupMaterialsByFolder, type FolderMutationResult, type MaterialFolder } from "../api/materialFolders";
import type { Material } from "../api/types";
import { studentPaths } from "../paths";

const materialCount = (n: number) => (n === 1 ? "1 material" : `${n} materials`);

function materialFacts(item: Material): string {
  const file = item.file ? `${fileKindLabel(item.file)} · ${formatBytes(item.file.size)}` : "No file";
  return [item.kind, file, item.added].join(" · ");
}

export function FolderNameDialog({
  open,
  mode,
  initialName = "",
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  mode: "create" | "rename";
  initialName?: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => FolderMutationResult;
}) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string | undefined>();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const result = onSubmit(name);
    if (result.error) {
      setError(result.error);
      return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={mode === "create" ? "Create folder" : "Rename folder"}
        description={mode === "create" ? "Group class materials into a personal folder." : "Give this folder a new name."}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="material-folder-form">
              {mode === "create" ? "Create folder" : "Save name"}
            </Button>
          </>
        }
      >
        <form id="material-folder-form" onSubmit={handleSubmit} className="flex flex-col gap-3">
          <Field label="Folder name" hint="For example: Midterm Review or Lecture Slides" error={error} required>
            <Input
              autoFocus
              value={name}
              maxLength={60}
              placeholder="e.g. Midterm Review"
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError(undefined);
              }}
            />
          </Field>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteFolderDialog({
  folder,
  onOpenChange,
  onConfirm,
}: {
  folder: MaterialFolder | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (folder: MaterialFolder) => void;
}) {
  return (
    <Dialog open={Boolean(folder)} onOpenChange={onOpenChange}>
      <DialogContent
        title="Delete folder?"
        description={
          folder
            ? `“${folder.name}” will be removed. Materials inside won’t be deleted — they’ll move back to Unorganized.`
            : undefined
        }
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                if (folder) onConfirm(folder);
                onOpenChange(false);
              }}
            >
              Delete folder
            </Button>
          </>
        }
      />
    </Dialog>
  );
}

function AddMaterialsDialog({
  folder,
  materials,
  assignments,
  folderNames,
  onOpenChange,
  onSave,
}: {
  folder: MaterialFolder | null;
  materials: readonly Material[];
  assignments: Record<string, string>;
  folderNames: Map<string, string>;
  onOpenChange: (open: boolean) => void;
  onSave: (folderId: string, selectedIds: string[]) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(() => {
    if (!folder) return new Set();
    return new Set(materials.filter((item) => assignments[item.id] === folder.id).map((item) => item.id));
  });

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Dialog open={Boolean(folder)} onOpenChange={onOpenChange}>
      <DialogContent
        title={folder ? `Organize “${folder.name}”` : "Organize folder"}
        description="Choose which materials belong in this folder. Selecting a material from another folder moves it here."
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (folder) onSave(folder.id, [...selected]);
                onOpenChange(false);
              }}
            >
              Save folder ({selected.size})
            </Button>
          </>
        }
      >
        {materials.length === 0 ? (
          <p className="m-0 text-body text-muted">This class has no materials yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
            {materials.map((item) => {
              const currentFolderId = assignments[item.id];
              const otherFolder = currentFolderId && folder && currentFolderId !== folder.id ? folderNames.get(currentFolderId) : undefined;
              const checked = selected.has(item.id);
              return (
                <li key={item.id}>
                  <label className="flex min-h-touch cursor-pointer items-center gap-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(item.id)}
                      className="size-4 shrink-0 accent-primary-700"
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-body font-semibold text-ink break-words">{item.title}</span>
                      <span className="text-body text-muted">
                        {item.kind}
                        {otherFolder ? ` · Currently in ${otherFolder}` : ""}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function OrganizeMaterialRow({
  item,
  folders,
  currentFolderId,
  onMove,
  onCreateAndMove,
}: {
  item: Material;
  folders: readonly MaterialFolder[];
  currentFolderId: string | undefined;
  onMove: (materialId: string, folderId: string | null) => void;
  onCreateAndMove: (materialId: string) => void;
}) {
  const navigate = useNavigate();
  return (
    <li className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => navigate(studentPaths.material(item.id))}
        className={cn(
          "flex min-h-touch min-w-0 flex-1 items-center gap-3 rounded-control border-0 bg-transparent px-1 py-3 text-left font-sans text-ink sm:gap-4",
          "hover:bg-primary-50 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus",
        )}
      >
        <IconTile tone="bg-info-soft text-info">
          <FileTypeIcon type={item.file?.type ?? "text"} />
        </IconTile>
        <span className="flex min-w-0 flex-1 flex-col">
          <strong className="text-card-title font-semibold break-words">{item.title}</strong>
          <span className="text-body text-muted break-words">{materialFacts(item)}</span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
      </button>

      <Menu>
        <MenuTrigger asChild>
          <IconButton label={`Organize ${item.title}`}>
            <FolderInput />
          </IconButton>
        </MenuTrigger>
        <MenuContent>
          <MenuLabel>Move to folder</MenuLabel>
          {folders.map((folder) => {
            const active = currentFolderId === folder.id;
            return (
              <MenuItem key={folder.id} onSelect={() => onMove(item.id, folder.id)}>
                <Folder aria-hidden />
                <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                {active && <Check aria-hidden className="text-primary-700" />}
              </MenuItem>
            );
          })}
          {folders.length > 0 && <MenuSeparator />}
          <MenuItem onSelect={() => onCreateAndMove(item.id)}>
            <FolderPlus aria-hidden />
            <span>New folder &amp; move…</span>
          </MenuItem>
          {currentFolderId && (
            <>
              <MenuSeparator />
              <MenuItem onSelect={() => onMove(item.id, null)}>
                <X aria-hidden />
                <span>Remove from folder</span>
              </MenuItem>
            </>
          )}
        </MenuContent>
      </Menu>
    </li>
  );
}

export interface FolderViewProps {
  allMaterials: readonly Material[];
  shownMaterials: readonly Material[];
  folders: readonly MaterialFolder[];
  assignments: Record<string, string>;
  onCreateFolder: (name: string) => FolderMutationResult;
  onRenameFolder: (folderId: string, name: string) => FolderMutationResult;
  onDeleteFolder: (folderId: string) => void;
  onMoveMaterial: (materialId: string, folderId: string | null) => void;
  onSetFolderMaterials: (folderId: string, materialIds: string[]) => void;
}

export function FolderView({
  allMaterials,
  shownMaterials,
  folders,
  assignments,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onMoveMaterial,
  onSetFolderMaterials,
}: FolderViewProps) {
  const toast = useContext(ToastContext);
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [nameDialog, setNameDialog] = useState<{ mode: "create" | "rename"; folder?: MaterialFolder; pendingMaterialId?: string } | null>(null);
  const [deletingFolder, setDeletingFolder] = useState<MaterialFolder | null>(null);
  const [organizingFolder, setOrganizingFolder] = useState<MaterialFolder | null>(null);

  const folderNames = new Map(folders.map((folder) => [folder.id, folder.name]));
  const { groups } = groupMaterialsByFolder({ folders, assignments }, shownMaterials);
  const activeGroup = openFolderId ? groups.find((group) => group.folder.id === openFolderId) ?? null : null;

  const handleSaveFolderMembers = (folderId: string, selectedIds: string[]) => {
    onSetFolderMaterials(folderId, selectedIds);
    const name = folderNames.get(folderId) ?? "folder";
    toast?.show({ title: `Updated “${name}”`, tone: "success" });
  };

  const handleMove = (materialId: string, folderId: string | null) => {
    onMoveMaterial(materialId, folderId);
    if (folderId) {
      toast?.show({ title: `Moved to “${folderNames.get(folderId) ?? "folder"}”`, tone: "success" });
    } else {
      toast?.show({ title: "Removed from folder", tone: "neutral" });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {activeGroup ? (
        <section aria-labelledby={`folder-${activeGroup.folder.id}`} className="flex flex-col gap-4 rounded-card border border-line bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="ghost" icon={<ArrowLeft />} onClick={() => setOpenFolderId(null)}>
                All folders
              </Button>
            </div>
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" icon={<Plus />} onClick={() => setOrganizingFolder(activeGroup.folder)}>
                Add materials
              </Button>
              <Menu>
                <MenuTrigger asChild>
                  <IconButton label={`Folder actions for ${activeGroup.folder.name}`}>
                    <MoreVertical />
                  </IconButton>
                </MenuTrigger>
                <MenuContent>
                  <MenuItem onSelect={() => setNameDialog({ mode: "rename", folder: activeGroup.folder })}>
                    <Pencil aria-hidden />
                    <span>Rename folder</span>
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem className="text-danger" onSelect={() => setDeletingFolder(activeGroup.folder)}>
                    <Trash2 aria-hidden className="text-danger!" />
                    <span>Delete folder</span>
                  </MenuItem>
                </MenuContent>
              </Menu>
            </div>
          </div>

          <div className="flex items-center gap-3 border-b border-line pb-3">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-control bg-primary-100 text-primary-700">
              <Folder className="size-5" />
            </span>
            <h3 id={`folder-${activeGroup.folder.id}`} className="m-0 flex flex-wrap items-baseline gap-x-2 font-sans text-card-title font-semibold">
              {activeGroup.folder.name}
              <span className="text-body font-normal text-muted">{materialCount(activeGroup.materials.length)}</span>
            </h3>
          </div>

          {activeGroup.materials.length > 0 ? (
            <RowList label={`Materials in ${activeGroup.folder.name}`}>
              {activeGroup.materials.map((item) => (
                <OrganizeMaterialRow
                  key={item.id}
                  item={item}
                  folders={folders}
                  currentFolderId={assignments[item.id]}
                  onMove={handleMove}
                  onCreateAndMove={(materialId) => setNameDialog({ mode: "create", pendingMaterialId: materialId })}
                />
              ))}
            </RowList>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-control border border-dashed border-line-strong px-4 py-8 text-center">
              <p className="m-0 text-body text-muted">No materials in this folder yet.</p>
              <Button type="button" variant="secondary" icon={<Plus />} onClick={() => setOrganizingFolder(activeGroup.folder)}>
                Add materials
              </Button>
            </div>
          )}
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="m-0 text-body text-muted">
              Create your own folders to organize this class’s materials. Only you can see your folders.
            </p>
            <Button type="button" icon={<FolderPlus />} onClick={() => setNameDialog({ mode: "create" })}>
              New folder
            </Button>
          </div>

          {folders.length === 0 ? (
            <EmptyState
              illustration={folderFiles}
              title="No folders yet"
              description="Create folders like Midterm Review or Lecture Slides to organize your materials."
              action={
                <Button type="button" icon={<FolderPlus />} onClick={() => setNameDialog({ mode: "create" })}>
                  Create folder
                </Button>
              }
            />
          ) : (
            <ul aria-label="My folders" className="m-0 flex list-none flex-col gap-3 p-0">
              {groups.map(({ folder, materials }) => (
                <li key={folder.id} className="flex items-center gap-2 rounded-card border border-line bg-surface p-2 pr-3">
                  <button
                    type="button"
                    onClick={() => setOpenFolderId(folder.id)}
                    className={cn(
                      "group flex min-h-touch min-w-0 flex-1 items-center gap-3 rounded-control border-0 bg-transparent p-2 text-left font-sans text-ink transition-colors sm:gap-4",
                      "hover:bg-primary-50 focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus motion-reduce:transition-none",
                    )}
                  >
                    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-control bg-primary-100 text-primary-700">
                      <Folder className="size-5" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <strong className="text-card-title font-semibold break-words">{folder.name}</strong>
                      <span className="text-body text-muted">{materialCount(materials.length)}</span>
                    </span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-muted group-hover:text-ink" />
                  </button>
                  <Menu>
                    <MenuTrigger asChild>
                      <IconButton label={`Folder actions for ${folder.name}`}>
                        <MoreVertical />
                      </IconButton>
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem onSelect={() => setOrganizingFolder(folder)}>
                        <Plus aria-hidden />
                        <span>Add materials</span>
                      </MenuItem>
                      <MenuItem onSelect={() => setNameDialog({ mode: "rename", folder })}>
                        <Pencil aria-hidden />
                        <span>Rename folder</span>
                      </MenuItem>
                      <MenuSeparator />
                      <MenuItem className="text-danger" onSelect={() => setDeletingFolder(folder)}>
                        <Trash2 aria-hidden className="text-danger!" />
                        <span>Delete folder</span>
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {nameDialog && (
        <FolderNameDialog
          key={`${nameDialog.mode}-${nameDialog.folder?.id ?? "new"}-${nameDialog.pendingMaterialId ?? ""}`}
          open
          mode={nameDialog.mode}
          initialName={nameDialog.folder?.name ?? ""}
          onOpenChange={(open) => {
            if (!open) setNameDialog(null);
          }}
          onSubmit={(name) => {
            if (nameDialog.mode === "create") {
              const result = onCreateFolder(name);
              if (!result.error && result.folder) {
                if (nameDialog.pendingMaterialId) {
                  onMoveMaterial(nameDialog.pendingMaterialId, result.folder.id);
                  toast?.show({ title: `Created “${result.folder.name}” and moved material`, tone: "success" });
                } else {
                  toast?.show({ title: `Created folder “${result.folder.name}”`, tone: "success" });
                }
              }
              return result;
            }
            if (!nameDialog.folder) return { state: { folders: [...folders], assignments }, error: "Folder not found." };
            const result = onRenameFolder(nameDialog.folder.id, name);
            if (!result.error && result.folder) {
              toast?.show({ title: `Renamed folder to “${result.folder.name}”`, tone: "success" });
            }
            return result;
          }}
        />
      )}

      <DeleteFolderDialog
        folder={deletingFolder}
        onOpenChange={(open) => {
          if (!open) setDeletingFolder(null);
        }}
        onConfirm={(folder) => {
          onDeleteFolder(folder.id);
          if (openFolderId === folder.id) setOpenFolderId(null);
          toast?.show({ title: `Deleted folder “${folder.name}”`, tone: "neutral" });
        }}
      />

      {organizingFolder && (
        <AddMaterialsDialog
          key={organizingFolder.id}
          folder={organizingFolder}
          materials={allMaterials}
          assignments={assignments}
          folderNames={folderNames}
          onOpenChange={(open) => {
            if (!open) setOrganizingFolder(null);
          }}
          onSave={handleSaveFolderMembers}
        />
      )}
    </div>
  );
}
