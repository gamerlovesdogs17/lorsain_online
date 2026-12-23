/** Shared active-state check for Terena Speaker office rows. */
export function terenaSpeakerRowActive(row: {
  vacatedAt?: Date | null;
  terenaSpeakerTerm?: { status?: string } | null;
}): boolean {
  return !row.vacatedAt && row.terenaSpeakerTerm?.status !== "ended";
}
