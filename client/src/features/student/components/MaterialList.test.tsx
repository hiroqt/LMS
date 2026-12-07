import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { Toaster } from "../../../shared/ui/toast/Toaster";
import { axeViolations } from "../../../test/axe";
import type { Course, StudentCatalog } from "../api/types";
import { ClassMaterials } from "./MaterialList";

const course: Course = {
  id: "cs101",
  name: "Introduction to Programming",
  section: "BSIT 1A",
  subject: "Programming",
  symbol: "code",
  teacher: "Prof. Reyes",
  room: "Lab 204",
  next: "Mon 9:00 AM",
  count: 30,
  about: "Foundations of programming.",
};

const catalog: StudentCatalog = {
  me: { id: "s1", firstName: "Alex", name: "Alex Cruz" },
  courses: [course],
  modules: [
    { id: "mod1", courseId: "cs101", title: "Week 1", order: 1 },
  ],
  assessments: [],
  questions: {},
  featured: [],
  activitySubmissions: {},
  examGrades: {},
  attempts: {},
  materials: [
    {
      id: "m1",
      courseId: "cs101",
      moduleId: "mod1",
      title: "Variables Guide",
      kind: "Study guide",
      summary: "How variables work",
      added: "Nov 10",
      createdAt: "2026-11-10T08:00:00Z",
      file: null,
    },
    {
      id: "m2",
      courseId: "cs101",
      moduleId: "mod1",
      title: "Loops Slides",
      kind: "Slides",
      summary: "For and while loops",
      added: "Nov 12",
      createdAt: "2026-11-12T08:00:00Z",
      file: null,
    },
  ],
  announcements: [],
  attendance: [],
  academicEvents: [],
  classmates: [],
  completed: [],
};

function renderMaterials() {
  return render(
    <MemoryRouter>
      <Toaster>
        <ClassMaterials course={course} catalog={catalog} />
      </Toaster>
    </MemoryRouter>,
  );
}

describe("ClassMaterials · My folders", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows only folders in My folders and reveals contents when a folder is clicked", async () => {
    const user = userEvent.setup();
    renderMaterials();

    // Switch to My folders view
    await user.click(screen.getByRole("button", { name: "My folders" }));
    expect(screen.getByText("No folders yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Variables Guide/ })).not.toBeInTheDocument();

    // Create a new folder
    await user.click(screen.getByRole("button", { name: "Create folder" }));
    const createDialog = screen.getByRole("dialog", { name: "Create folder" });
    await user.type(within(createDialog).getByLabelText(/Folder name/), "Midterm Review");
    await user.click(within(createDialog).getByRole("button", { name: "Create folder" }));

    // Top-level list shows only the folder, not its contents
    const folderList = screen.getByRole("list", { name: "My folders" });
    const folderButton = within(folderList).getByRole("button", { name: /^Midterm Review/ });
    expect(folderButton).toHaveTextContent("0 materials");
    expect(screen.queryByRole("button", { name: /^Variables Guide/ })).not.toBeInTheDocument();

    // Click the folder to open its contents
    await user.click(folderButton);
    expect(screen.getByText("No materials in this folder yet.")).toBeInTheDocument();

    // Add a material to the opened folder
    const [addMaterialsButton] = screen.getAllByRole("button", { name: "Add materials" });
    expect(addMaterialsButton).toBeDefined();
    await user.click(addMaterialsButton!);
    const organizeDialog = screen.getByRole("dialog", { name: /Organize “Midterm Review”/ });
    await user.click(within(organizeDialog).getByLabelText(/Variables Guide/));
    await user.click(within(organizeDialog).getByRole("button", { name: /Save folder/ }));

    expect(screen.getByRole("button", { name: /^Variables Guide/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Loops Slides/ })).not.toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);

    // Go back to all folders and verify count updated
    await user.click(screen.getByRole("button", { name: "All folders" }));
    expect(screen.queryByRole("button", { name: /^Variables Guide/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Midterm Review/ })).toHaveTextContent("1 material");

    // Rename the folder from the folder list
    await user.click(screen.getByRole("button", { name: "Folder actions for Midterm Review" }));
    await user.click(screen.getByRole("menuitem", { name: "Rename folder" }));
    const renameDialog = screen.getByRole("dialog", { name: "Rename folder" });
    const renameInput = within(renameDialog).getByLabelText(/Folder name/);
    await user.clear(renameInput);
    await user.type(renameInput, "Finals Prep");
    await user.click(within(renameDialog).getByRole("button", { name: "Save name" }));

    expect(screen.getByRole("button", { name: /^Finals Prep/ })).toBeInTheDocument();

    // Delete the folder
    await user.click(screen.getByRole("button", { name: "Folder actions for Finals Prep" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete folder" }));
    const deleteDialog = screen.getByRole("dialog", { name: "Delete folder?" });
    await user.click(within(deleteDialog).getByRole("button", { name: "Delete folder" }));

    expect(screen.queryByRole("button", { name: /^Finals Prep/ })).not.toBeInTheDocument();
    expect(screen.getByText("No folders yet")).toBeInTheDocument();
  });
});

describe("ClassMaterials · YouTube video materials (D-101)", () => {
  beforeEach(() => localStorage.clear());

  it("says a material is a YouTube video instead of 'No file'", () => {
    const video = { ...catalog.materials[0]!, id: "m3", title: "Loops, explained", kind: "Video", added: "Nov 14", createdAt: "2026-11-14T08:00:00Z", videoUrl: "https://www.youtube.com/watch?v=Ab3dEf6hIj0" };
    render(
      <MemoryRouter>
        <Toaster>
          <ClassMaterials course={course} catalog={{ ...catalog, materials: [...catalog.materials, video] }} />
        </Toaster>
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: /^Loops, explained/ })).toHaveTextContent("Video · YouTube video · Nov 14");
    expect(screen.getByRole("button", { name: /^Variables Guide/ })).toHaveTextContent("Study guide · No file · Nov 10");
  });
});
