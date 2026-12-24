"use client";

import { EventsPanel } from "./EventsPanel";
import PlayerEventCard from "./PlayerEventCard";
import DebateCard from "./DebateCard";
import { SituationRoomLink } from "@/components/crises/SituationRoomLink";

export default function ActionEvents() {
  return (
    <EventsPanel>
      <PlayerEventCard />
      <DebateCard />
      <SituationRoomLink />
    </EventsPanel>
  );
}
