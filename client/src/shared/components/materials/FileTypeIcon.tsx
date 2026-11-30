import { File, FileImage, FileSpreadsheet, FileText, Presentation } from "lucide-react";
import type { FileTypeKey } from "../../api/overview";

/** One icon per file type, for a file card and the viewer's title (D-079). Decorative. */
export function FileTypeIcon({ type, className }: { type: FileTypeKey | null; className?: string }) {
  const Icon = type === "pdf" || type === "word" || type === "text" ? FileText : type === "excel" ? FileSpreadsheet : type === "powerpoint" ? Presentation : type === "image" ? FileImage : File;
  return <Icon aria-hidden className={className} />;
}
