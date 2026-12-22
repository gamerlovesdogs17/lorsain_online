import { redirect } from "next/navigation";

/**
 * Legacy officials and vacancies page. Terena's officeholders, vacancies and
 * delegation are presented on the National Assembly page, which reads live
 * elected officials rather than the inherited US Senate seat table.
 */
export default function OfficialsPage() {
  redirect("/assembly");
}
