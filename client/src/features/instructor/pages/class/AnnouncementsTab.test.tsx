import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axeViolations } from "../../../../test/axe";
import { Toaster } from "../../../../shared/ui/toast/Toaster";
import type { ActionResult } from "../../api/actions";
import type { Classroom, RoleStore, User } from "../../api/types";
import type { ClassContent } from "../../api/selectors";
import { AnnouncementsTab } from "./AnnouncementsTab";

type Post = (classroomId: string, input: { title: string; message: string }) => Promise<ActionResult>;
type PostTo = (classroomIds: string[], input: { title: string; message: string }) => Promise<ActionResult>;
const publishAnnouncement = vi.fn<Post>();
const publishAnnouncementTo = vi.fn<PostTo>();
vi.mock("../../api/actions", () => ({ useInstructorActions: () => ({ publishAnnouncement, publishAnnouncementTo }) }));

// Fictional classes: the instructor teaches three current classes and one archived one; another teacher has one more.
const room = (id: string, subjectId: string, section: string, instructorId = "instructor-1", status = "active"): Classroom =>
  ({ id, subjectId, section, instructorId, status }) as Classroom;
const store = {
  classrooms: [
    room("db-a", "s-db", "BSIT · Year 2 · Section A"),
    room("db-b", "s-db", "BSIT · Year 2 · Section B"),
    room("web-a", "s-web", "BSIT · Year 3 · Section A"),
    room("old", "s-db", "BSIT · Year 2 · Section Z", "instructor-1", "archived"),
    room("theirs", "s-web", "BSIT · Year 3 · Section B", "instructor-2"),
  ],
  subjects: [
    { id: "s-db", code: "IT204", title: "Database Management Systems" },
    { id: "s-web", code: "IT212", title: "Web Application Development" },
  ],
} as unknown as RoleStore;
const instructor = { id: "instructor-1", firstName: "Daniel", lastName: "Cruz", role: "instructor", status: "active" } as User;
const content = { modules: [], materials: [], activities: [], exams: [], announcements: [], students: [] } as unknown as ClassContent;

function setup(classId = "db-a", teacher: User = instructor) {
  const user = userEvent.setup();
  const current = store.classrooms.find((item) => item.id === classId)!;
  render(
    <Toaster>
      <AnnouncementsTab store={store} room={current} subject={undefined} instructor={teacher} content={content} goTab={() => undefined} />
    </Toaster>,
  );
  return user;
}

async function write(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "New announcement" }));
  await user.type(screen.getByRole("textbox", { name: /^Title/ }), "No class Friday");
  await user.type(screen.getByRole("textbox", { name: /^Message/ }), "Read chapter 4 instead.");
}

const postTo = () => screen.getByRole("group", { name: "Post to" });
const box = (name: RegExp) => within(postTo()).getByRole("checkbox", { name });

beforeEach(() => {
  publishAnnouncement.mockReset().mockResolvedValue({ ok: true });
  publishAnnouncementTo.mockReset().mockResolvedValue({ ok: true });
});

describe("AnnouncementsTab · Post to (D-078)", () => {
  it("lists this class first, ticked, then the instructor's other current classes only", async () => {
    const user = setup();
    await write(user);
    const boxes = within(postTo()).getAllByRole("checkbox");
    expect(boxes.map((item) => item.closest("label")?.textContent)).toEqual([
      "IT204 · Database Management Systems · BSIT · Year 2 · Section A (this class)",
      "IT204 · Database Management Systems · BSIT · Year 2 · Section B",
      "IT212 · Web Application Development · BSIT · Year 3 · Section A",
    ]);
    expect(boxes.map((item) => (item as HTMLInputElement).checked)).toEqual([true, false, false]);
    expect(postTo()).toHaveAccessibleDescription("Each class you tick gets its own copy.");
    expect(await axeViolations()).toEqual([]);
  });

  it("posts to this class alone as before", async () => {
    const user = setup();
    await write(user);
    await user.click(screen.getByRole("button", { name: "Post announcement" }));
    expect(publishAnnouncement).toHaveBeenCalledExactlyOnceWith("db-a", { title: "No class Friday", message: "Read chapter 4 instead." });
    expect(publishAnnouncementTo).not.toHaveBeenCalled();
    expect(await screen.findByText("Announcement posted")).toBeInTheDocument();
  });

  it("posts one copy to each ticked class and says how many", async () => {
    const user = setup();
    await write(user);
    await user.click(box(/Section B/));
    await user.click(box(/IT212/));
    await user.click(screen.getByRole("button", { name: "Post to 3 classes" }));
    expect(publishAnnouncementTo).toHaveBeenCalledExactlyOnceWith(["db-a", "db-b", "web-a"], { title: "No class Friday", message: "Read chapter 4 instead." });
    expect(await screen.findByText("Posted to 3 classes")).toBeInTheDocument();
    // The form closes, and opens next time with only this class ticked.
    await user.click(screen.getByRole("button", { name: "New announcement" }));
    expect(within(postTo()).getAllByRole("checkbox").map((item) => (item as HTMLInputElement).checked)).toEqual([true, false, false]);
  });

  it("can post to other classes without this one; Select all and Clear", async () => {
    const user = setup();
    await write(user);
    await user.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("button", { name: "Post to 3 classes" })).toBeInTheDocument();
    await user.click(box(/this class/));
    await user.click(screen.getByRole("button", { name: "Post to 2 classes" }));
    expect(publishAnnouncementTo).toHaveBeenCalledExactlyOnceWith(["db-b", "web-a"], expect.anything());
  });

  it("asks for at least one class, and posts nothing", async () => {
    const user = setup();
    await write(user);
    await user.click(screen.getByRole("button", { name: "Clear" }));
    await user.click(screen.getByRole("button", { name: "Post announcement" }));
    expect(postTo()).toHaveAccessibleDescription("Each class you tick gets its own copy. Choose at least one class.");
    expect(publishAnnouncement).not.toHaveBeenCalled();
    expect(publishAnnouncementTo).not.toHaveBeenCalled();
  });

  it("keeps the form and says why when the server refuses", async () => {
    publishAnnouncementTo.mockResolvedValue({ ok: false, message: "Some classes are no longer offered in ISMS, so their content is read-only. Not posted to: IT204 Database Management Systems (BSIT · Year 2 · Section B). Nothing was posted." });
    const user = setup();
    await write(user);
    await user.click(box(/Section B/));
    await user.click(screen.getByRole("button", { name: "Post to 2 classes" }));
    expect(await screen.findByText(/Nothing was posted\./)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /^Title/ })).toHaveValue("No class Friday");
  });

  it("shows no class list to an instructor with one class", async () => {
    const user = setup("theirs", { ...instructor, id: "instructor-2" });
    await write(user);
    expect(screen.queryByRole("group", { name: "Post to" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Post announcement" }));
    expect(publishAnnouncement).toHaveBeenCalledExactlyOnceWith("theirs", expect.anything());
  });

  // D-085: the picture appears only while the class has nothing posted, and is never announced.
  it("shows a picture while nothing is posted, and hides it while writing", async () => {
    const user = setup();
    const picture = () => document.querySelector('img[alt=""]');
    expect(screen.getByText("No announcements yet.")).toBeInTheDocument();
    expect(picture()).toHaveAttribute("src", expect.stringContaining("pin-to-board"));
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New announcement" }));
    expect(picture()).not.toBeInTheDocument();
  });

  it("shows no picture once the class has an announcement", () => {
    const posted = { ...content, announcements: [{ id: "a-1", classroomId: "db-a", title: "Welcome", message: "Hello", createdAt: "2026-10-20T08:00:00Z" }] } as unknown as ClassContent;
    render(
      <Toaster>
        <AnnouncementsTab store={store} room={store.classrooms[0]!} subject={undefined} instructor={instructor} content={posted} goTab={() => undefined} />
      </Toaster>,
    );
    expect(screen.getByRole("heading", { name: "Welcome" })).toBeInTheDocument();
    expect(document.querySelector("img")).not.toBeInTheDocument();
  });
});
