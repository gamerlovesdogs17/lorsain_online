/**
 * @vitest-environment happy-dom
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OfficeholderPortrait } from "./OfficeholderPortrait";

vi.mock("next/image", () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} alt={props.alt ?? ""} />
  ),
}));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe("OfficeholderPortrait", () => {
  it("renders an accessible portrait for a photographed holder", () => {
    render(
      <OfficeholderPortrait
        role="President"
        holder={{
          name: "Mara Velic",
          avatarUrl: "/portraits/terena-photo/TER-P-0001.webp",
          href: "/politicians/npp/12",
        }}
      />
    );
    expect(screen.getByRole("img", { name: "Portrait of Mara Velic" })).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/politicians/npp/12");
  });

  it("renders initials and name for a holder without a portrait", () => {
    render(<OfficeholderPortrait role="Minister" holder={{ name: "Daro Sen", avatarUrl: null }} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("D")).toBeTruthy();
    expect(screen.getByText("Daro Sen")).toBeTruthy();
  });

  it("renders the vacancy label when no holder exists", () => {
    render(<OfficeholderPortrait role="Speaker" holder={null} vacancyLabel="Vacant seat" />);
    expect(screen.getByText("Vacant seat")).toBeTruthy();
  });
});
