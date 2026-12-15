import { Paperclip } from "lucide-react";
import { useState } from "react";
import type { SchoolAnnouncement } from "../../api/schoolNews";
import type { Viewer } from "../../api/viewer";
import { useSchoolAnnouncements } from "../../hooks/useSchoolNews";
import { formatDue } from "../../lib/format";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { LoadError, Loading } from "../LoadState";
import { SectionHeading } from "../SectionHeading";
import { StaleNote } from "./StaleNote";

/** Shown before "Show all", so what follows on the page is not pushed far down. */
const FIRST = 5;

const audienceNote = { everyone: null, students: "For students", personnel: "For personnel" } as const;

function Announcement({ item }: { item: SchoolAnnouncement }) {
  const meta = [item.postedByName, audienceNote[item.audience], item.postedAt && formatDue(item.postedAt)].filter(Boolean).join(" · ");
  return (
    <Card className="flex flex-col gap-1 p-4">
      {meta && <p className="m-0 text-body text-muted">{meta}</p>}
      <h3 className="m-0 text-card-title font-semibold break-words">{item.title}</h3>
      {item.message && <p className="m-0 max-w-prose text-body break-words whitespace-pre-line">{item.message}</p>}
      {item.hasAttachments && (
        <p className="m-0 flex items-center gap-2 text-body text-muted">
          <Paperclip aria-hidden className="size-4 shrink-0" />
          This announcement has files. Open them in ISMS.
        </p>
      )}
    </Card>
  );
}

/**
 * The school's announcements from ISMS for the person reading (D-107), newest first. It loads and
 * fails on its own, so the rest of the page works when ISMS is down.
 */
export function SchoolAnnouncements({ viewer, className }: { viewer: Viewer; className?: string }) {
  const news = useSchoolAnnouncements(viewer);
  const [all, setAll] = useState(false);
  const items = news.data?.items ?? [];

  let body;
  if (news.isPending) body = <Loading label="Loading school announcements" />;
  else if (news.isError) body = <LoadError error={news.error} what="School announcements" onRetry={() => void news.refetch()} />;
  else if (!items.length) {
    body = (
      <Card className="p-4">
        <p className="m-0 text-body text-muted">
          {news.data.available ? "No school announcements right now." : "This LMS is not connected to the school’s announcements in ISMS."}
        </p>
      </Card>
    );
  } else {
    body = (
      <>
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {(all ? items : items.slice(0, FIRST)).map((item) => <li key={item.id}><Announcement item={item} /></li>)}
        </ul>
        {items.length > FIRST && !all && (
          <Button variant="secondary" className="self-start" onClick={() => setAll(true)}>Show all {items.length} school announcements</Button>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="school-news" className={className ?? "flex flex-col gap-3"}>
      <SectionHeading id="school-news" title="School announcements" count={news.data?.available ? items.length : undefined} />
      <StaleNote data={news.data} />
      {body}
    </section>
  );
}
