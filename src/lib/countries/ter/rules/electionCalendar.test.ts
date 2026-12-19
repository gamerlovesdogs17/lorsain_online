import { describe, expect, it } from "vitest";
import {
  terenaNextRegularPresidentialPoll,
  terenaPresidentialElectionTimeline,
} from "./electionCalendar";

describe("Terena presidential election calendar", () => {
  it("derives native filing and polling turns from the constitutional poll date", () => {
    expect(
      terenaPresidentialElectionTimeline({ startingYear: 2028, pollDate: "2028-10-14" })
    ).toMatchObject({
      pollDate: "2028-10-14",
      assumptionDate: "2029-01-20",
      cycle: 1,
      startTurn: 10,
      primaryEndTurn: 34,
      endTurn: 39,
      assumptionTurn: 52,
    });
  });

  it("schedules the next regular contest after the prior poll", () => {
    expect(terenaNextRegularPresidentialPoll({ startingYear: 2028 })).toBe("2028-10-14");
    expect(
      terenaNextRegularPresidentialPoll({ startingYear: 2028, afterPollDate: "2028-10-14" })
    ).toBe("2033-10-08");
    expect(
      terenaPresidentialElectionTimeline({ startingYear: 2028, pollDate: "2033-10-08" })
    ).toMatchObject({ cycle: 2, startTurn: 249, primaryEndTurn: 273, endTurn: 278 });
  });

  it("normalizes a date to the next regular poll", () => {
    expect(
      terenaPresidentialElectionTimeline({ startingYear: 2028, pollDate: "2028-01-01" }).pollDate
    ).toBe("2028-10-14");
  });
});
