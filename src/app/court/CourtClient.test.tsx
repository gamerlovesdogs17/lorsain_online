/**
 * @vitest-environment happy-dom
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CourtClient } from "./CourtClient";
import type { CourtReadModel } from "./courtTypes";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("next/image", () => ({
  default: (props: React.ImgHTMLAttributes<HTMLImageElement>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} alt={props.alt ?? ""} />
  ),
}));
vi.mock("@/components/lorsain/InstitutionalHeader", () => ({
  InstitutionalHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

const court: CourtReadModel = {
  seats: [
    {
      seatIndex: 0,
      seatTitle: "Chief Justice",
      chief: true,
      occupied: true,
      holderName: "Ada Vell",
      holderAvatarUrl: "/portraits/terena-photo/TER-P-0001.webp",
      holderIdentity: "npp:1",
      party: null,
      termEnds: "2035-01-01",
      appointedDate: "2028-01-01",
      legalPhilosophy: null,
      vacancyReason: null,
    },
    {
      seatIndex: 1,
      seatTitle: "Associate Justice",
      chief: false,
      occupied: true,
      holderName: "Bram Orin",
      holderAvatarUrl: null,
      holderIdentity: "npp:2",
      party: "Civic Reform Party",
      termEnds: "2034-01-01",
      appointedDate: "2028-01-01",
      legalPhilosophy: null,
      vacancyReason: null,
    },
    {
      seatIndex: 2,
      seatTitle: "Associate Justice",
      chief: false,
      occupied: false,
      holderName: null,
      holderAvatarUrl: null,
      holderIdentity: null,
      party: null,
      termEnds: null,
      appointedDate: null,
      legalPhilosophy: null,
      vacancyReason: "vacant",
    },
  ],
  vacancies: 1,
  nominations: [
    {
      id: "nom-1",
      seatIndex: 2,
      nomineeName: "Celia Marn",
      nomineeAvatarUrl: "/portraits/terena-photo/TER-P-0002.webp",
      party: "Independent",
      status: "pending_confirmation",
      openedTurn: 5,
      openedDate: "2029-01-01",
      closesTurn: 8,
      closesDate: "2029-04-01",
      ballots: {},
    },
  ],
  cases: [
    {
      id: "case-1",
      title: "Test constitutional case",
      kind: "constitutional_review",
      ground: "proportionality",
      challengedType: "bill",
      filedBy: "A citizen",
      question: "Does the bill respect the Constitution?",
      status: "open",
      openedTurn: 4,
      openedDate: "2028-12-01",
      votes: {},
    },
  ],
  history: [
    {
      id: "hist-1",
      kind: "appointment",
      summary: "Ada Vell seated as Chief Justice.",
      turn: 1,
      date: "2028-01-01",
      seatIndex: 0,
    },
  ],
};

describe("CourtClient", () => {
  it("renders justice and nominee photographs, initials for portraitless justices, and switches tabs", () => {
    render(
      <CourtClient
        initialCourt={court}
        turn={10}
        date="2030-01-01"
        signedIn={false}
        roles={{ president: false, assembly: false, justice: false, citizen: false }}
      />
    );
    expect(screen.getByRole("img", { name: "Portrait of Ada Vell" }).getAttribute("src")).toBe(
      "/portraits/terena-photo/TER-P-0001.webp"
    );
    expect(screen.queryByRole("img", { name: "Portrait of Bram Orin" })).toBeNull();
    expect(screen.getByText("B")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Portrait of Celia Marn" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Portrait licences and attribution/i }).getAttribute("href")
    ).toBe("/legal/portraits");

    fireEvent.click(screen.getByRole("button", { name: /Cases \(1\)/i }));
    expect(screen.getByText("Test constitutional case")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^History$/i }));
    expect(screen.getByText("Ada Vell seated as Chief Justice.")).toBeTruthy();
  });
});
