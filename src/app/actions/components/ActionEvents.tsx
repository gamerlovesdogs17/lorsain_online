"use client";

import { EventsPanel } from "./EventsPanel";
import PlayerEventCard from "./PlayerEventCard";
import DebateCard from "./DebateCard";
import CrisisActionCard from "./CrisisActionCard";

export default function ActionEvents() {
  return (
    <EventsPanel>
      <PlayerEventCard />
      <DebateCard />
      <CrisisActionCard />
    </EventsPanel>
  );
}
