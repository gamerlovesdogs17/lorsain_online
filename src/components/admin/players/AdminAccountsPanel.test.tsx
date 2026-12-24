/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminAccountsPanel } from "./AdminAccountsPanel";

const admin = {
  userId: "507f1f77bcf86cd799439011",
  username: "leadadmin",
  email: "leadadmin@example.com",
  role: "admin",
  isAdmin: true,
  isBanned: false,
  usable: true,
  adminSince: "2026-02-01T00:00:00.000Z",
  createdAt: "2026-01-01T00:00:00.000Z",
};
const bannedAdmin = {
  ...admin,
  userId: "507f1f77bcf86cd799439012",
  username: "oldadmin",
  email: "oldadmin@example.com",
  isBanned: true,
  usable: false,
};
const candidate = {
  userId: "507f1f77bcf86cd799439013",
  username: "citizen",
  email: "citizen@example.com",
  displayName: "Citizen One",
  role: "player",
  isAdmin: false,
  isBanned: false,
};

let currentAdmins = [admin, bannedAdmin];
const posts: Array<{ url: string; body: Record<string, unknown> }> = [];

beforeEach(() => {
  currentAdmins = [admin, bannedAdmin];
  posts.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        posts.push({ url, body });
        if (url.endsWith("/grant")) {
          currentAdmins = [...currentAdmins, { ...admin, ...body, usable: true, isAdmin: true }];
        }
        return new Response(JSON.stringify({ success: true, message: "Saved." }), { status: 200 });
      }
      if (url.includes("lookup=")) {
        return new Response(JSON.stringify({ accounts: [candidate] }), { status: 200 });
      }
      return new Response(JSON.stringify({ administrators: currentAdmins }), { status: 200 });
    })
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdminAccountsPanel", () => {
  it("lists administrators and protects the last usable administrator", async () => {
    render(<AdminAccountsPanel />);
    expect(await screen.findByText(/Administrators \(2, 1 usable\)/)).toBeTruthy();
    const revokeButtons = screen.getAllByRole("button", { name: "Revoke access" });
    expect(revokeButtons[0]).toHaveProperty("disabled", true);
    expect(revokeButtons[0]?.getAttribute("title")).toContain("last usable administrator");
    expect(revokeButtons[1]).toHaveProperty("disabled", false);
  });

  it("requires the exact username before granting administrator access", async () => {
    render(<AdminAccountsPanel />);
    await screen.findByText(/Administrators \(2, 1 usable\)/);
    fireEvent.change(screen.getByLabelText("Search accounts to promote"), {
      target: { value: "citizen" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search accounts" }));
    expect(await screen.findByText(/Citizen One \(citizen\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Choose account" }));
    const confirmInput = screen.getByLabelText("Type citizen to confirm");
    const grantButton = screen.getByRole("button", { name: "Grant administrator access" });
    expect(grantButton).toHaveProperty("disabled", true);
    fireEvent.change(confirmInput, { target: { value: "citizen" } });
    expect(grantButton).toHaveProperty("disabled", false);
    fireEvent.click(grantButton);
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({
      url: "/api/admin/administrators/grant",
      body: {
        userId: candidate.userId,
        username: candidate.username,
        email: candidate.email,
        confirmation: "citizen",
      },
    });
  });

  it("requires the exact username before revoking administrator access", async () => {
    render(<AdminAccountsPanel />);
    await screen.findByText(/Administrators \(2, 1 usable\)/);
    const revokeButtons = screen.getAllByRole("button", { name: "Revoke access" });
    fireEvent.click(revokeButtons[1]!);
    const confirmInput = await screen.findByLabelText("Type oldadmin to confirm");
    const revokeButton = screen.getByRole("button", { name: "Revoke administrator access" });
    expect(revokeButton).toHaveProperty("disabled", true);
    fireEvent.change(confirmInput, { target: { value: "oldadmin" } });
    expect(revokeButton).toHaveProperty("disabled", false);
    fireEvent.click(revokeButton);
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({
      url: "/api/admin/administrators/revoke",
      body: {
        userId: bannedAdmin.userId,
        username: bannedAdmin.username,
        email: bannedAdmin.email,
        confirmation: "oldadmin",
      },
    });
  });
});
