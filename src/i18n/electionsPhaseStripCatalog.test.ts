import { describe, expect, it } from "vitest";
import enElections from "../../messages/en/elections.json";
import deElections from "../../messages/de/elections.json";
import {
  clientNamespacesForPath,
  pickClientNamespaces,
  signedOutTemplateNamespaces,
} from "./clientCatalog";

describe("election phase strip message catalog", () => {
  it("ships the elections namespace on every route that renders the strip", () => {
    expect(clientNamespacesForPath("/elections/TER-president")).toContain("elections");
    expect(clientNamespacesForPath("/country/ter/parties/1")).toContain("elections");
    expect(signedOutTemplateNamespaces("/elections/TER-president")).toContain("elections");
    expect(signedOutTemplateNamespaces("/country/ter/parties/1")).toContain("elections");
  });

  it("resolves phaseStrip labels instead of raw message keys", () => {
    const picked = pickClientNamespaces({ elections: enElections.elections }, ["elections"]) as {
      elections: { phaseStrip: Record<string, string> };
    };
    expect(picked.elections.phaseStrip.primaryElection).toBe("Primary Election");
    expect(picked.elections.phaseStrip.generalElection).toBe("General Election");
    expect(picked.elections.phaseStrip.opensIn).toBeTruthy();
    expect(picked.elections.phaseStrip.endsIn).toBeTruthy();
    expect(deElections.elections.phaseStrip.primaryElection).toBe("Vorwahl");
    expect(deElections.elections.phaseStrip.generalElection).toBe("Hauptwahl");
  });
});
