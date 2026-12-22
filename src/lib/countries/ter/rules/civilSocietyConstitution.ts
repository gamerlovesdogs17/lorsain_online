import type { ConstitutionalOrderState } from "./constitutionalOrder";
import { terenaJudicialReviewRule } from "./constitutionalLaw";

/**
 * Operative civil society consequences of the constitutional order.
 *
 * These rules are read by the civil society commands, turn host, media desk
 * and approval modifier provider. They make the Article II alternatives
 * actual gameplay inputs instead of stored text.
 */
export interface TerenaCivilSocietyRule {
  mode: ConstitutionalOrderState["civilLiberties"];
  registrationRequired: boolean;
  permitRequiredForProtest: boolean;
  permitRequiredForCampaign: boolean;
  organizingCapacityBonus: number;
  restrictionReviewable: boolean;
  suspensionAuthority: "none" | "government_order" | "court_ordered";
  allowCriticalAdvocacy: boolean;
  note: string;
}

export interface TerenaPressRule {
  mode: ConstitutionalOrderState["pressFreedom"];
  licenseRequiredForEditorials: boolean;
  publicBroadcasterReachMultiplier: number;
  alignedOutletReachMultiplier: number;
  criticalOutletReachMultiplier: number;
  editorialCapPerTurn: number;
  pluralismPenalty: number;
  note: string;
}

export function terenaCivilSocietyRule(order: ConstitutionalOrderState): TerenaCivilSocietyRule {
  const review = terenaJudicialReviewRule(order);
  switch (order.civilLiberties) {
    case "broad_democratic_liberties":
      return {
        mode: order.civilLiberties,
        registrationRequired: false,
        permitRequiredForProtest: false,
        permitRequiredForCampaign: false,
        organizingCapacityBonus: 6,
        restrictionReviewable: true,
        suspensionAuthority: "court_ordered",
        allowCriticalAdvocacy: true,
        note: "Association and assembly need no prior permission, and organizing capacity is higher. Restrictions require a court order.",
      };
    case "security_qualified_liberties":
      return {
        mode: order.civilLiberties,
        registrationRequired: true,
        permitRequiredForProtest: true,
        permitRequiredForCampaign: false,
        organizingCapacityBonus: 0,
        restrictionReviewable: review.executiveActsReviewable,
        suspensionAuthority: "government_order",
        allowCriticalAdvocacy: true,
        note: "Public protests need a permit and organizations must be registered. Government restrictions are reviewable under the operative judicial review mode.",
      };
    case "restricted_political_expression":
      return {
        mode: order.civilLiberties,
        registrationRequired: true,
        permitRequiredForProtest: true,
        permitRequiredForCampaign: true,
        organizingCapacityBonus: -4,
        restrictionReviewable: false,
        suspensionAuthority: "government_order",
        allowCriticalAdvocacy: false,
        note: "Political expression outside registered organizations is restricted. Protests and campaigns need permits, and critical organizations can be suspended without court review.",
      };
    case "standard_charter":
    default:
      return {
        mode: order.civilLiberties,
        registrationRequired: false,
        permitRequiredForProtest: false,
        permitRequiredForCampaign: false,
        organizingCapacityBonus: 0,
        restrictionReviewable: true,
        suspensionAuthority: "court_ordered",
        allowCriticalAdvocacy: true,
        note: "Association, assembly and advocacy follow ordinary law with proportionality review by the courts.",
      };
  }
}

export function terenaPressRule(
  order: ConstitutionalOrderState,
  _governingEconomicLean = 0
): TerenaPressRule {
  switch (order.pressFreedom) {
    case "licensed_press":
      return {
        mode: order.pressFreedom,
        licenseRequiredForEditorials: true,
        publicBroadcasterReachMultiplier: 1,
        alignedOutletReachMultiplier: 1.2,
        criticalOutletReachMultiplier: 0.65,
        editorialCapPerTurn: 1,
        pluralismPenalty: 6,
        note: "Editorials need a communications licence. Outlets whose editorial line conflicts with the governing economic lean face licence limits and reduced reach.",
      };
    case "state_media_priority":
      return {
        mode: order.pressFreedom,
        licenseRequiredForEditorials: false,
        publicBroadcasterReachMultiplier: 1.55,
        alignedOutletReachMultiplier: 1.25,
        criticalOutletReachMultiplier: 0.8,
        editorialCapPerTurn: 1,
        pluralismPenalty: 4,
        note: "The public broadcaster has wider reach and government-aligned outlets receive distribution priority.",
      };
    case "free_press":
    default:
      return {
        mode: order.pressFreedom,
        licenseRequiredForEditorials: false,
        publicBroadcasterReachMultiplier: 1,
        alignedOutletReachMultiplier: 1,
        criticalOutletReachMultiplier: 1,
        editorialCapPerTurn: 2,
        pluralismPenalty: 0,
        note: "Outlets publish freely without licensing or distribution preference.",
      };
  }
}

/**
 * License status used by licensed press rules. Public broadcast is chartered;
 * a private outlet is licensed only while its editorial line stays close to
 * the governing economic lean. The comparison is deterministic.
 */
export function terenaOutletLicenseStatus(input: {
  order: ConstitutionalOrderState;
  isPublicBroadcaster: boolean;
  editorialStance: number;
  governingEconomicLean: number;
}): "licensed" | "restricted" | "public_charter" {
  if (input.isPublicBroadcaster) return "public_charter";
  if (input.order.pressFreedom !== "licensed_press") return "licensed";
  return Math.abs(input.editorialStance - input.governingEconomicLean) <= 0.45
    ? "licensed"
    : "restricted";
}
