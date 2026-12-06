# Auto-queue pairing states

Related: [planning](../planning.md) · [user story](../user_story.md) · [sequence](uml_diagram/sequence-auto-queue.md)

Same state set as today; only `Negotiating -> Ready` via `autoAssign` is new. Report/confirm edges are not used.

```mermaid
stateDiagram-v2
  [*] --> Negotiating: created (RR all at start / Swiss round / DE bracket sync)
  Negotiating --> Ready: autoAssign (both free), agreedTime = now
  Negotiating --> DoubleNoShow: RR fallback cap reached (safety net, no end date)
  Ready --> InProgress: both check in (markReady, TTL #555)
  Ready --> Walkover: grace passed, one present (#554)
  Ready --> DoubleNoShow: grace passed, none present (RR/Swiss)
  Ready --> Walkover: grace passed, none present (DE: higher seed)
  InProgress --> Ready: next series game (#558 absence window)
  InProgress --> Completed: game / series ends
  Completed --> [*]
  Walkover --> [*]
  DoubleNoShow --> [*]
```
