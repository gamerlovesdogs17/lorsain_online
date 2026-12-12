"use client";

import { useRouter } from "next/navigation";
import { ElectoralMap } from "@/components/maps/ElectoralMap";

/** Client bridge: map selection jumps to the open race for that constituency when known. */
export function ElectionsMapNav({
  raceByConstituency,
}: {
  raceByConstituency: Record<string, string>;
}) {
  const router = useRouter();
  return (
    <ElectoralMap
      initialMode="constituencies"
      onSelect={(id, mode) => {
        if (mode !== "constituencies") {
          router.push(`/elections?province=${encodeURIComponent(id)}`);
          return;
        }
        const raceId = raceByConstituency[id];
        if (raceId) router.push(`/campaign/${raceId}`);
        else router.push(`/elections?constituency=${encodeURIComponent(id)}`);
      }}
    />
  );
}
