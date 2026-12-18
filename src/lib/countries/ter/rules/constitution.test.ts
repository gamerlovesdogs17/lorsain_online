import { describe, expect, it } from "vitest";
import {
  terenaRegularElectionOnOrAfter,
  terenaAssumptionDate,
  terenaActingSuccessor,
  terenaVacancyCalendar,
  terenaRemainderCountsAsElectedTerm,
} from "./constitution";
import { TER_NATIONAL_CONFIG } from "../elections/billLifecycle";
import { getLegislativeProcess } from "@/lib/legislature/process";

describe("canonical Terena constitutional adapters", () => {
  it("uses strict 180-day and 90-day civil deadlines across leap years", () => {
    expect(terenaVacancyCalendar("2028-04-16")).toMatchObject({
      daysToRegularPoll: 181,
      specialRequired: true,
      specialPollDeadline: "2028-07-15",
    });
    expect(terenaVacancyCalendar("2028-04-17")).toMatchObject({
      daysToRegularPoll: 180,
      specialRequired: false,
    });
    expect(terenaVacancyCalendar("2028-01-01").specialPollDeadline).toBe("2028-03-31");
    expect(() => terenaVacancyCalendar("2028-02-30")).toThrow();
  });
  it("counts elected remainders strictly above half, never acting service", () => {
    const term = { termStart: "2029-01-20", termEnd: "2034-01-20", acting: false };
    expect(terenaRemainderCountsAsElectedTerm({ ...term, assumptionDate: "2031-07-21" })).toBe(
      true
    );
    expect(terenaRemainderCountsAsElectedTerm({ ...term, assumptionDate: "2031-07-22" })).toBe(
      false
    );
    expect(
      terenaRemainderCountsAsElectedTerm({ ...term, assumptionDate: "2029-01-20", acting: true })
    ).toBe(false);
    expect(() =>
      terenaRemainderCountsAsElectedTerm({ ...term, assumptionDate: "2034-01-20" })
    ).toThrow();
  });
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
