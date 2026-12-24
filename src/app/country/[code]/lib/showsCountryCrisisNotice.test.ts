import { describe, expect, it } from "vitest";
import { showsCountryCrisisNotice } from "./showsCountryCrisisNotice";

describe("showsCountryCrisisNotice", () => {
  it("keeps the compact notice on ordinary country pages", () => {
    expect(showsCountryCrisisNotice("/country/ter/executive", "TER")).toBe(true);
    expect(showsCountryCrisisNotice("/country/ter/economy", "TER")).toBe(true);
    expect(showsCountryCrisisNotice(null, "TER")).toBe(true);
  });

  it("omits the notice from the Assembly page family", () => {
    expect(showsCountryCrisisNotice("/assembly", "TER")).toBe(false);
    expect(showsCountryCrisisNotice("/assembly/committees", "TER")).toBe(false);
    expect(showsCountryCrisisNotice("/country/ter/legislature", "TER")).toBe(false);
    expect(showsCountryCrisisNotice("/country/ter/legislature/", "ter")).toBe(false);
  });

  it("does not treat other countries' legislature paths as Terena Assembly paths", () => {
    expect(showsCountryCrisisNotice("/country/us/legislature", "TER")).toBe(true);
  });
});
