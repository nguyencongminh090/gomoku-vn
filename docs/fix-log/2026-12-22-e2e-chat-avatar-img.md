# e2e security-boundary chat test failed on the sender's avatar

**Symptom:** CI on `dev` red; `e2e/security-boundary.spec.ts` chat test got 1 `<img>` in `#chat-messages`, expected 0.
**Root cause:** since #659 a chat line's avatar is always an `<img>` (silhouette fallback; before: initials text).
The test counted every `<img>` in the chat. Message text is still a text node: no XSS.
**Fix:** count `img:not([data-player-photo])`. Test only, no product code.
**Verified:** failed before, passes after, isolated server + temp DB (chromium).
