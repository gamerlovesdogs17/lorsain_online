import { describe, expect, it } from "vitest";
import {
  terenaAssemblyRegularTimeline,
  terenaAssemblyTermFor,
  terenaAssemblyVacancyCalendar,
  terenaNextRegularAssemblyPoll,
} from "./assemblyLifecycle";

describe("Terena Assembly lifecycle rules", () => {
  it("anchors the regular term to the second Sunday in May and June 1", () => {
    expect(terenaAssemblyTermFor("2026-05-10")).toEqual({
      pollDate: "2026-05-10",
      assumptionDate: "2026-06-01",
      termEnd: "2030-06-01",
      cycle: 2026,
    });
    expect(terenaNextRegularAssemblyPoll({ startingYear: 2028, afterPollDate: "2026-05-10" })).toBe(
      "2030-05-12"
    );
    expect(terenaAssemblyTermFor("2030-05-12")).toMatchObject({
      assumptionDate: "2030-06-01",
      termEnd: "2034-06-01",
    });
  });

  it("opens filing 30 turns before the poll and closes it eight turns before", () => {
    const timeline = terenaAssemblyRegularTimeline({ startingYear: 2028, pollDate: "2030-05-12" });
    expect(timeline.startTurn).toBe(timeline.primaryEndTurn - 30);
    expect(timeline.primaryEndTurn).toBe(timeline.endTurn - 8);
    expect(timeline.assumptionTurn).toBeGreaterThan(timeline.endTurn);
  });

  it("requires a special election only when more than 180 days remain", () => {
    const early = terenaAssemblyVacancyCalendar({
      vacancyDate: "2029-01-10",
      termEnd: "2030-06-01",
    });
    expect(early.specialRequired).toBe(true);
    expect(early.winnerServes).toBe("remainder_of_term");
    expect(early.calendarResets).toBe(false);
    expect(early.regularPoll).toBe("2030-05-12");
    expect(early.specialPollDeadline).toBe("2029-04-10");

    const late = terenaAssemblyVacancyCalendar({
      vacancyDate: "2029-12-20",
      termEnd: "2030-06-01",
    });
    expect(late.specialRequired).toBe(false);
  });

  it("rejects vacancies after the term has ended", () => {
    expect(() =>
      terenaAssemblyVacancyCalendar({ vacancyDate: "2030-06-02", termEnd: "2030-06-01" })
    ).toThrow("outside the sitting term");
  });
});
