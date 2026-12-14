import { describe, expect, it } from "vitest";
import offices from "../data/terena_offices.json";
import constitution from "../data/terena_constitution.json";
import { TER_INSTITUTIONS } from "../institutions";
import {
  TER_CABINET_POSITIONS,
  TER_CABINET_GROUPS,
  TER_CANONICAL_OFFICE_IDS,
  TER_CABINET_MECHANICS,
} from "./positions";
import { getCabinetPositions, isDirectAppointmentSeat } from "@/lib/constants/cabinetPositions";
import { getAllCabinetMechanics } from "@/lib/constants/cabinetMechanics";
import { getCabinetPositionGroup } from "@/lib/constants/cabinetPositionGroups";
import { getMinisterialOrders } from "@/lib/constants/cabinetOrders";
import { ECON_COUNTRY_CABINET_POSITIONS } from "@/lib/constants/econCountryCabinet";

describe("Terena canonical cabinet", () => {
  const ministers = offices.offices.filter((office) => office.kind === "minister");

  it("exposes exactly the canonical ministries through the native country catalog", () => {
    expect(getCabinetPositions("TER")).toBe(TER_CABINET_POSITIONS);
    expect(TER_INSTITUTIONS.cabinet.positions).toBe(TER_CABINET_POSITIONS);
    expect(TER_CABINET_POSITIONS).toHaveLength(12);
    expect(new Set(TER_CABINET_POSITIONS.map((seat) => seat.id)).size).toBe(ministers.length);
    expect(TER_CABINET_POSITIONS.map((seat) => TER_CANONICAL_OFFICE_IDS[seat.id])).toEqual(
      ministers.map((office) => office.id)
    );
    for (const minister of ministers) {
      const seat = TER_CABINET_POSITIONS.find(
        (entry) => TER_CANONICAL_OFFICE_IDS[entry.id] === minister.id
      )!;
      expect(seat.name).toBe(minister.title);
      expect(seat.yearEnabled).toBe(Number(constitution.effective_date.slice(0, 4)));
      expect(minister.selection.method).toBe("presidential_appointment");
      expect(isDirectAppointmentSeat("TER", seat.id)).toBe(true);
    }
    expect(getCabinetPositions("TER").some((seat) => seat.id === "director_of_intelligence")).toBe(
      false
    );
    expect(getCabinetPositions("FR")).toBe(ECON_COUNTRY_CABINET_POSITIONS);
  });

  it("uses one dashboard and group definition for every canonical seat", () => {
    expect(getAllCabinetMechanics("TER")).toBe(TER_CABINET_MECHANICS);
    expect(TER_INSTITUTIONS.cabinet.mechanics).toBe(TER_CABINET_MECHANICS);
    expect(Object.keys(TER_CABINET_MECHANICS).sort()).toEqual(
      TER_CABINET_POSITIONS.map((seat) => seat.id).sort()
    );
    for (const seat of TER_CABINET_POSITIONS) {
      const dashboard = TER_CABINET_MECHANICS[seat.id];
      expect(dashboard.positionId).toBe(seat.id);
      expect(dashboard.department).toBe(seat.name.replace("Minister", "Ministry"));
      expect(dashboard.nationalMetrics.length).toBeGreaterThan(0);
      expect(getCabinetPositionGroup("TER", seat.id)).toBe(TER_CABINET_GROUPS[seat.id]);
      expect(getMinisterialOrders("TER", seat.id)).toEqual([]);
      expect(dashboard.tierSetting).toBeUndefined();
      expect(dashboard.emergency).toBeUndefined();
    }
  });

  it("routes existing national portfolios to canonical seats without opening the country", () => {
    const ids = new Set(TER_CABINET_POSITIONS.map((seat) => seat.id));
    for (const id of Object.values(TER_INSTITUTIONS.positions)) {
      if (id) expect(ids.has(id)).toBe(true);
    }
    expect(ids.has(TER_INSTITUTIONS.config.financeMinisterCabinetId!)).toBe(true);
    expect(TER_INSTITUTIONS.config.status).toBe("coming-soon");
  });
});
