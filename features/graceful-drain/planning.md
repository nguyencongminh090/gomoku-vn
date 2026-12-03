# Planning: graceful drain
Open questions (owner):
1. Snapshot where? new `room_snapshots` table vs JSON file; TTL.
2. Which rooms persist: ranked/active games only, or lobby rooms too?
3. Clock policy during the gap: pause both clocks, or let them run?
4. Max acceptable restart gap (target seconds) and banner wording.
5. Rollout: behind an env flag first?
Sequencing: questions -> sequence diagram -> todo F525 -> flag-gated implementation.
