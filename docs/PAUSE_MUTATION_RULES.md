# Pause mutation rules

While `world_state.metadata.paused === true`:

## Allowed (players)

- Spend political actions from the frozen allowance.
- Player-initiated political commands via the web API (introduce bills, vote, message, campaign, cabinet actions by humans, etc.).
- Admin pause/resume and registration mode changes.

## Blocked (time / NPCs / automation)

- Monthly tick advance and catch-up.
- Statistics / economy monthly advance.
- NPC legislation introduction and NPC presidential simulation.
- Inactivity notice and retirement timers.
- Automatic resolution of elections/votes that rely on wall-clock expiry without freeze restoration (deadlines themselves are frozen on pause and restored on resume).

The sim-worker returns early when paused and also refuses tick claims if pause is set mid-loop.
