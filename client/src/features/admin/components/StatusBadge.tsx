import { Badge } from "../../../shared/ui/Badge";

/** Record status as a text badge (never color alone, C-004). */
export function StatusBadge({ active, labels = ["Active", "Inactive"] }: { active: boolean; labels?: readonly [string, string] }) {
  return <Badge tone={active ? "success" : "neutral"}>{active ? labels[0] : labels[1]}</Badge>;
}
