import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GettingStartedCard } from "./GettingStartedCard";

const steps = [
  {
    id: "join-party",
    title: "Join a party",
    body: "Pick a party that fits your platform.",
    link: "/country/ter/parties",
    done: false,
  },
  {
    id: "campaign-action",
    title: "Make yourself known",
    body: "Run a Campaign action to build influence.",
    link: "/actions",
    done: true,
  },
  {
    id: "first-vote",
    title: "Cast your first vote",
    body: "Once you hold a seat, vote on a bill.",
    link: "/country/ter/legislature",
    done: false,
    optional: true,
  },
];

describe("GettingStartedCard", () => {
  it("shows progress, incomplete links and completed state", () => {
    const html = renderToStaticMarkup(
      <GettingStartedCard steps={steps} completedCount={1} total={2} />
    );
    expect(html).toContain("Getting started");
    expect(html).toContain("1 of 2 required steps done");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="50"');
    expect(html).toContain('href="/country/ter/parties"');
    expect(html).toContain('aria-label="Open step: Join a party"');
    expect(html).toContain("completed");
    expect(html).toContain("optional");
    expect(html).toContain("Done");
    expect(html).not.toContain("NaN");
  });
});
