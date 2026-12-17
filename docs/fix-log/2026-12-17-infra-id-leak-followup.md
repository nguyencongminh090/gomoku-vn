# 2026-12-17 11:52 — untracked Origin identifiers: follow-up and correction
## Prompt
"hãy liệt kê các commit đã làm lộ IP, đánh giá mức độ" → "okay" (redact on main). Corrects the earlier
2026-12-17 entry `2026-12-17-infra-id-leak.md`, whose "Fix" and "Not covered" lines are out of date.
## Root cause
1. The scanner's own new test used a real address as its fixture, and test files were exempt from the scan,
   so nothing blocked it (found by the automated security review).
2. Two older docs on `main` still held a home address: the PR that redacted `main` carried only the design
   note, and the "clean" check searched for the wrong address range.
## Fix
Fixture now assembles a documentation-style value; the IP rule also covers test files. Values redacted on
`main` and `dev` (PR #38, PR #39). Repository history rewritten for the server identifiers; residual
exposure is deliberately not described here (public repo).
## Verification
Server identifiers: fresh clone of branches and tags scanned clean. Home address: 0 files on the current
tips of `main` and `dev`. Not done: IP change, host-side cache purge.
Lesson: verify a redaction by scanning every public address in the tree, not the one you expect.
