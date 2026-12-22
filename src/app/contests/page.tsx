import { redirect } from "next/navigation";

/** Legacy contests bookmark: electoral contests now live on the elections page. */
export default function LegacyContestsPage() {
  redirect("/elections");
}
