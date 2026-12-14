import type { ShippingPreset } from "@/lib/world/eraRoster";
import type { CountryEraOverride } from "../../contract";
import { TER_1953 } from "./1953";
import { TER_1979 } from "./1979";
import { TER_1991 } from "./1991";
import { TER_1999 } from "./1999";
import { TER_2007 } from "./2007";
import { TER_2019 } from "./2019";
import { TER_2023 } from "./2023";
import { TER_2027 } from "./2027";

/**
 * TER per-era overrides, one per shipping preset.
 * Terena 2028 scenario preset is future work; shipping eras stay empty overlays.
 */
export const TER_ERAS: Record<ShippingPreset, CountryEraOverride> = {
  "1953-default": TER_1953,
  "1979-default": TER_1979,
  "1991-default": TER_1991,
  "1999-default": TER_1999,
  "2007-default": TER_2007,
  "2019-default": TER_2019,
  "2023-default": TER_2023,
  "2027-default": TER_2027,
};
