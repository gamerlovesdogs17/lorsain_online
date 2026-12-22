import { redirect } from "next/navigation";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { COUNTRY_CONFIGS, type CountryId } from "@/lib/constants/countries";

/**
 * Redirect shell: /elections sends players to the active Lorsain world's
 * elections page. Characters from another configured country keep their own
 * country page; visitors and accounts without a character go to Terena.
 */
export default async function ElectionsRedirect() {
  const user = await getAuthUserWithCharacter();
  const characterCountry = user?.character?.countryId as CountryId | undefined;
  const countryId: CountryId =
    characterCountry && COUNTRY_CONFIGS[characterCountry] ? characterCountry : "TER";
  redirect(`/country/${countryId.toLowerCase()}/elections`);
}
