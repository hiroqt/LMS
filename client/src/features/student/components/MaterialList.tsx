import { CalendarArrowDown, Folder, FolderTree, MonitorPlay } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { fileKindLabel, formatBytes } from "../../../shared/api/assignments";
import { reading } from "../../../shared/assets/illustrations";
import { FileTypeIcon } from "../../../shared/components/files/FileTypeIcon";
import { IconTile, ListRow, RowList } from "../../../shared/components/ListRow";
import { SectionHeading } from "../../../shared/components/SectionHeading";
import { usePersistentState } from "../../../shared/hooks/usePersistentState";
import { Badge } from "../../../shared/ui/Badge";
import { EmptyState } from "../../../shared/ui/EmptyState";
import { FilterChip, FilterChipGroup } from "../../../shared/ui/FilterChip";
import { SegmentedControl } from "../../../shared/ui/SegmentedControl";
import { materialsByModule, newestFirst } from "../api/selectors";
import type { Course, Material, StudentCatalog } from "../api/types";
import { useMaterialFolders } from "../hooks/useMaterialFolders";
import { studentPaths } from "../paths";
import { ListSearch } from "./ListSearch";
import { FolderView } from "./MaterialFolders";

/** "Study guide · PDF · 1.2 MB · Nov 12", "Video · YouTube video · Nov 12" (D-101), or "… · No file · …" */
function materialFacts(item: Material): string {
  const file = item.file ? `${fileKindLabel(item.file)} · ${formatBytes(item.file.size)}` : item.videoUrl ? null : "No file";
  return [item.kind, file, item.videoUrl ? "YouTube video" : null, item.added].filter(Boolean).join(" · ");
}

/** Materials as rows: the whole row opens the material (C-015). */
export function MaterialRows({ materials, label, folderNames }: { materials: readonly Material[]; label: string; folderNames?: Record<string, string> }) {
  const navigate = useNavigate();
  return (
    <RowList label={label}>
      {materials.map((item) => {
        const folderName = folderNames?.[item.id];
        return (
          <ListRow
            key={item.id}
            lead={<IconTile tone="bg-info-soft text-info">{!item.file && item.videoUrl ? <MonitorPlay aria-hidden /> : <FileTypeIcon type={item.file?.type ?? "text"} />}</IconTile>}
            title={item.title}
            meta={materialFacts(item)}
            trail={folderName ? <Badge tone="brand">{folderName}</Badge> : undefined}
            onOpen={() => navigate(studentPaths.material(item.id))}
          />
        );
      })}
    </RowList>
  );
}

type Order = "module" | "newest" | "folders";
const ORDERS = [
  // Three labels don't fit a 320px phone side by side: there they are icons, each still named (D-083).
  { value: "module", label: "By module", icon: <FolderTree aria-hidden />, iconOnlyOnPhone: true },
  { value: "newest", label: "Newest first", icon: <CalendarArrowDown aria-hidden />, iconOnlyOnPhone: true },
  { value: "folders", label: "My folders", icon: <Folder aria-hidden />, iconOnlyOnPhone: true },
] as const;

/**
 * A class's materials (D-067): grouped by module, newest first, or organized into the student's
 * personal folders; narrowed by resource type and by a search of titles, descriptions, and file names.
 */
export function ClassMaterials({ course, catalog }: { course: Course; catalog: StudentCatalog }) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [order, setOrder] = usePersistentState<Order>("tmcc-student-materials-order", "module");
  const { folders, assignments, addFolder, renameFolder, deleteFolder, moveMaterial, addMaterialsToFolder } = useMaterialFolders(course.id);
  const all = catalog.materials.filter((item) => item.courseId === course.id);
  const kinds = [...new Set(all.map((item) => item.kind))];
  const q = query.trim().toLowerCase();
  const matches = (item: Material) =>
    (kind === "all" || item.kind === kind) && (!q || `${item.title} ${item.kind} ${item.summary} ${item.file?.name ?? ""}`.toLowerCase().includes(q));
  const shown = all.filter(matches);
  const groups = materialsByModule({ modules: catalog.modules, materials: shown }, course.id);
  const folderById = new Map(folders.map((folder) => [folder.id, folder.name]));
  const materialFolderNames: Record<string, string> = {};
  for (const [materialId, folderId] of Object.entries(assignments)) {
    const folderName = folderById.get(folderId);
    if (folderName) materialFolderNames[materialId] = folderName;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <SectionHeading title="Class materials" count={all.length} />
        <ListSearch label="Search materials" placeholder="Search materials" value={query} onChange={setQuery} />
      </div>
      {all.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {kinds.length > 1 ? (
            <FilterChipGroup label="Filter by resource type">
              <FilterChip selected={kind === "all"} onClick={() => setKind("all")}>All types</FilterChip>
              {kinds.map((item) => (
                <FilterChip key={item} selected={kind === item} count={all.filter((material) => material.kind === item).length} onClick={() => setKind(item)}>
                  {item}
                </FilterChip>
              ))}
            </FilterChipGroup>
          ) : (
            <span />
          )}
          <SegmentedControl label="Order of materials" value={order} options={ORDERS} onChange={setOrder} />
        </div>
      )}

      {/* The class has none yet (D-057); a search or filter that finds nothing keeps the plain line. */}
      {all.length === 0 ? (
        <EmptyState illustration={reading} title="No materials found." />
      ) : shown.length === 0 ? (
        <p className="m-0 rounded-card border border-dashed border-line-strong p-4 text-body text-muted">No materials found.</p>
      ) : order === "folders" ? (
        <FolderView
          allMaterials={all}
          shownMaterials={shown}
          folders={folders}
          assignments={assignments}
          onCreateFolder={addFolder}
          onRenameFolder={renameFolder}
          onDeleteFolder={deleteFolder}
          onMoveMaterial={moveMaterial}
          onSetFolderMaterials={addMaterialsToFolder}
        />
      ) : order === "newest" ? (
        <div className="rounded-card border border-line bg-surface px-3">
          <MaterialRows materials={newestFirst(shown)} label="Materials, newest first" folderNames={materialFolderNames} />
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.id} aria-labelledby={`materials-${group.id}`} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
            <h3 id={`materials-${group.id}`} className="m-0 flex flex-wrap items-baseline gap-x-2 font-sans text-card-title font-semibold">
              {group.title}
              <span className="text-body font-normal text-muted">{count(group.materials.length + group.submodules.reduce((sum, sub) => sum + sub.materials.length, 0))}</span>
            </h3>
            {group.materials.length > 0 && <MaterialRows materials={group.materials} label={`Materials in ${group.title}`} folderNames={materialFolderNames} />}
            {group.submodules.map((sub) => (
              <section key={sub.id} aria-labelledby={`materials-${sub.id}`} className="flex flex-col gap-1 border-t border-line pt-3 sm:pl-4">
                <h4 id={`materials-${sub.id}`} className="m-0 font-sans text-body-lg font-semibold">{sub.title}</h4>
                <MaterialRows materials={sub.materials} label={`Materials in ${sub.title}`} folderNames={materialFolderNames} />
              </section>
            ))}
          </section>
        ))
      )}
    </div>
  );
}

const count = (n: number) => (n === 1 ? "1 material" : `${n} materials`);
