/**
 * @vitest-environment happy-dom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GovernorIdentity } from "./GovernorIdentity";

vi.mock("next/image", () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} alt={props.alt ?? ""} />
  ),
}));

const base = {
  name: "Mara Velic",
  href: "/politicians/npp/12",
  partyName: "Civic Reform Party",
  partyColor: "#3b82f6",
};

describe("GovernorIdentity", () => {
  it("renders a photograph with descriptive alt text and initials fallback", () => {
    const { rerender } = render(
      <GovernorIdentity
        holder={{ ...base, avatarUrl: "/portraits/terena-photo/TER-P-0001.webp" }}
      />
    );
    expect(screen.getByRole("img", { name: "Portrait of Mara Velic" }).getAttribute("src")).toBe(
      "/portraits/terena-photo/TER-P-0001.webp"
    );
    expect(screen.getByRole("link", { name: "Mara Velic" }).getAttribute("href")).toBe(
      "/politicians/npp/12"
    );

    rerender(<GovernorIdentity holder={{ ...base, avatarUrl: null }} />);
    expect(screen.queryByRole("img", { name: "Portrait of Mara Velic" })).toBeNull();
    expect(screen.getByText("M")).toBeTruthy();
  });

  it("handles a failed image by showing initials", () => {
    render(
      <GovernorIdentity holder={{ ...base, avatarUrl: "/portraits/terena-photo/missing.webp" }} />
    );
    fireEvent.error(screen.getByRole("img", { name: "Portrait of Mara Velic" }));
    expect(screen.getByText("M")).toBeTruthy();
  });
});
