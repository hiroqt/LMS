import { BookOpen, ChevronDown, ClipboardList, GraduationCap, ListChecks, Megaphone, Plus } from "lucide-react";
import { Button } from "../../../../shared/ui/Button";
import { Field, Select } from "../../../../shared/ui/Field";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "../../../../shared/ui/Menu";
import { TabsList, TabsTrigger } from "../../../../shared/ui/Tabs";
import { CLASS_SECTIONS, sectionSlug, type ClassSection, type CreateKind } from "../../paths";

const CREATE: Array<{ kind: CreateKind; label: string; icon: typeof BookOpen }> = [
  { kind: "material", label: "Material", icon: BookOpen },
  { kind: "assignment", label: "Assignment", icon: ClipboardList },
  { kind: "assessment", label: "Assessment", icon: GraduationCap },
  { kind: "announcement", label: "Announcement", icon: Megaphone },
  { kind: "rubrics", label: "Manage rubrics", icon: ListChecks },
];

/**
 * A class page's navigation (D-084): six sections as tabs where they fit, one "Go to" menu
 * where they don't (phones and narrow windows), and Create beside them. Render it inside the
 * page's `Tabs`; the menu and the tabs set the same section.
 */
export function ClassNav({ section, counts, onGo, onCreate }: {
  section: ClassSection;
  /** A number beside a section, e.g. the work waiting in To review. */
  counts: Partial<Record<ClassSection, number>>;
  onGo: (section: ClassSection) => void;
  onCreate: (kind: CreateKind) => void;
}) {
  const label = (item: ClassSection) => (counts[item] ? `${item} (${counts[item]})` : item);
  return (
    <div className="flex items-end gap-3 print:hidden">
      <TabsList aria-label="Classroom sections" className="hidden min-w-0 flex-1 @2xl:flex">
        {CLASS_SECTIONS.map((item) => (
          <TabsTrigger key={item} value={sectionSlug(item)}>
            {item}
            {counts[item] !== undefined && <> <span className="rounded-full bg-canvas px-2 text-body font-semibold">{counts[item]}</span></>}
          </TabsTrigger>
        ))}
      </TabsList>
      <Field label="Go to" className="min-w-0 flex-1 @2xl:hidden">
        <Select value={section} onChange={(event) => onGo(event.target.value as ClassSection)}>
          {CLASS_SECTIONS.map((item) => <option key={item} value={item}>{label(item)}</option>)}
        </Select>
      </Field>
      <Menu>
        <MenuTrigger asChild>
          <Button className="shrink-0" icon={<Plus aria-hidden className="size-4" />}>
            Create
            <ChevronDown aria-hidden className="size-4" />
          </Button>
        </MenuTrigger>
        <MenuContent className="w-56">
          {CREATE.map(({ kind, label: text, icon: Icon }) => (
            <MenuItem key={kind} onSelect={() => onCreate(kind)}>
              <Icon aria-hidden className="size-4 text-muted" />
              {text}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
    </div>
  );
}
