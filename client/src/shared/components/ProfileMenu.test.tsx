import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ProfileMenu } from "./ProfileMenu";

const open = async (props: Partial<Parameters<typeof ProfileMenu>[0]> = {}) => {
  const user = userEvent.setup();
  render(<ProfileMenu name="Alex Rivera" subtitle="Student" currentRole="student" onSwitchRole={vi.fn()} {...props} />);
  await user.click(screen.getByRole("button", { name: "Profile: Alex Rivera" }));
  return user;
};

describe("ProfileMenu", () => {
  it("offers Sign out when the workspace has one, and closes as it signs out (D-078)", async () => {
    const onSignOut = vi.fn();
    const user = await open({ onSignOut });
    await user.click(screen.getByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  });

  it("has no Sign out without one (Admin)", async () => {
    await open({ currentRole: "admin" });
    expect(screen.getByRole("group", { name: "Switch workspace" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  });
});
