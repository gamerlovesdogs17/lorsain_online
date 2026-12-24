/**
 * @vitest-environment happy-dom
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MemberAvatar } from "./AssemblyDirectory";
import type { TerenaAssemblyMember } from "@/lib/countries/ter/assemblyRead";

const member: TerenaAssemblyMember = {
  characterId: "member-1",
  sequentialId: 3,
  characterName: "Nora Venn",
  constituencyId: null,
  constituency: "National list",
  provinceIds: [],
  party: "1",
  partyName: "Labour Party",
  partyColor: "#c0392b",
  isNPP: true,
  seatsHeld: 1,
  avatarUrl: "/portraits/terena-photo/TER-P-0001.webp",
};

describe("AssemblyDirectory member roster", () => {
  it("keeps dense ordinary-member rows text-only with initials, never portrait images", () => {
    const { container } = render(<MemberAvatar member={member} />);
    expect(screen.getByText("NV")).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
  });
});
