# #557 — undo toast "Hoàn tác" overflowed its border (phone)
**Prompt:** "Chữ Hoàn tác sau khi đăng ký bị tràn viền"
**Root cause:** `.tm4-toast` is `position:fixed; left:50%`, so its shrink-to-fit width is capped near half the viewport; the flex button (no `flex:none`, wrappable label) shrank below its label while its inset-shadow outline stayed at the shrunken box. (Inferred from CSS; not measured in a real browser.)
**Fix:** `client/css/tournaments-m4.css` — toast `width:max-content` (still capped by `max-width`), button `flex:none; white-space:nowrap`, text span `min-width:0; overflow-wrap:anywhere`.
**Test:** `client/tests/tm4-toast-undo-overflow.test.js` (CSS-rule guard; jsdom has no layout). `?v=` bumped.
**Unverified:** real-browser look at 320/360/390 px.
