import { describe, expect, it } from "vitest";
import {
  terenaRegularElectionOnOrAfter,
  terenaAssumptionDate,
  terenaActingSuccessor,
} from "./constitution";
import { TER_NATIONAL_CONFIG } from "../elections/billLifecycle";
import { getLegislativeProcess } from "@/lib/legislature/process";

describe("canonical Terena constitutional adapters", () => {
  it("keeps the independent October/January presidency and May/June Assembly cycles", () => {
    expect(terenaRegularElectionOnOrAfter("president", "2028-01-01")).toBe("2028-10-14");
    expect(terenaAssumptionDate("president", "2028-10-14")).toBe("2029-01-20");
    expect(terenaRegularElectionOnOrAfter("president", "2028-10-15")).toBe("2033-10-08");
    expect(terenaRegularElectionOnOrAfter("terAssembly", "2026-05-10")).toBe("2026-05-10");
    expect(terenaRegularElectionOnOrAfter("terAssembly", "2028-01-01")).toBe("2030-05-12");
    expect(terenaAssumptionDate("terAssembly", "2030-05-12")).toBe("2030-06-01");
    expect(() => terenaRegularElectionOnOrAfter("president", "2028-02-30")).toThrow();
  });
  it("selects only the first available canonically ordered acting officeholder", () => {
    const holders = {
      OFFICE_SPEAKER: "speaker",
      OFFICE_MINISTER_JUSTICE: "justice",
      OFFICE_MINISTER_FINANCE: "finance",
      OFFICE_MINISTER_FOREIGN: "foreign",
    };
    expect(terenaActingSuccessor(holders)).toBe("speaker");
    expect(terenaActingSuccessor(holders, new Set(["speaker", "justice"]))).toBe("finance");
    expect(terenaActingSuccessor({})).toBeNull();
  });
  it("uses native ordinary bill stages and never offers presidential dissolution", () => {
    expect(TER_NATIONAL_CONFIG.stages.map((s) => s.status)).toEqual([
      "active",
      "enrolled",
      "veto_override",
    ]);
    expect(getLegislativeProcess("TER").dissolution).toBeNull();
    expect(getLegislativeProcess("TER").executive.canVeto).toBe(true);
  });
});
