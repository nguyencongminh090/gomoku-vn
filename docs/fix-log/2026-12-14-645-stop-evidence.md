# 2026-12-14 18:20 — #645 Reject unsupported Accuracy endpoints
## Root cause
The Time budget check counted external stops at or above the cap as reached.
The graph accepted every numeric reading, including readings from jobs with missing
or inconsistent counters. A saved reached flag alone cannot establish a valid endpoint.

## Fix
Check final totals against the last PV. Exclude external stops regardless of duration.
Recompute cap eligibility in the v1 scorer from mode, preset, reason and counters.
Keep a node watchdog fatal to the run. Leave gaps on both sides of a missing root.
See the [cap rules](../../features/rapfi-engine/p5-protocol.md#search-and-accounting).

## Verification
Engine job tests cover external stops beyond the cap and counters below the PV.
Scorer and replay tests cover stale reached flags and adjacent gaps. The Chromium wall
fixture now checks each plotted point against the recorded stop reason.
