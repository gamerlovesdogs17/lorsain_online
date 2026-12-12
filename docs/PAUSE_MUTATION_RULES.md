# Pause mutation rules

While `world_state.metadata.paused === true`:

## Allowed

- Account registration and character creation.
- Communication (messages / news reading).
- Viewing political information (directory, chamber, laws, constitution, statistics).
- Administration and moderation.
- Frozen political-action allowance is not consumed by blocked competitive actions.

## Blocked (competitive / time-sensitive)

- Introducing or amending bills; opening or casting legislative votes.
- Campaign actions and candidacy filing; casting election ballots.
- Cabinet appointments/dismissals, censure, court nominations.
- Constitutional proposals and provincial ratification.
- Whip instructions and party leadership contests.
- Monthly tick advance and catch-up.
- Statistics / economy monthly advance.
- NPC legislation and NPC presidential simulation.
- Inactivity notice and retirement timers (paused time does not count).

## Authoritative freeze

Admin pause and `ops-pause-world` both use the same deadline-freeze path (`pauseWorld` / shared `collectDeadlineRows`): election windows, legislative and institutional votes, bill vote clocks, party contests, and the next tick due time.

Worker tick claims refuse when paused under row lock and never write a stale metadata snapshot that could clear `paused` or `deadlineFreeze`.
