---
name: i18n-and-server-message-codes
description: Server sends language-neutral codes, client maps them to t() keys; checklist for new error codes, system chat, new text keys and the build whitelist that drops them
domain: gomoku-vn
tags: i18n,error-codes,socket,chat,client
apply_when: "before adding or changing any server error, system chat message, or user-visible string in server/ or client-v2/src/"
sources: "2026-08-04-todo-45-1-root-cause-auth-error-codes, 2026-08-04-todo-45-2-socket-level-error-codes, 2026-08-04-todo-45-followup-system-chat-and-middleware, 2026-08-06-todo-46-login-js-password-toggle-i18n-fallback, 2026-08-12-todo-103-followup-wall-second-move-i18n-key, 2026-08-14-todo-120-login-language-toggle, 2026-12-12-tournament-modal-i18n-keys, 2026-12-21-system-chat-lines, 2026-12-22-confirm-dialog-keys, 2026-12-22-club-tab-title, 2026-12-22-home-english-gomoku; TODO #45 #46 #103 #120"
last_reviewed: 2026-12-22
confidence: high
---
# i18n and server message codes

## Why this note exists
Server-sent Vietnamese text ignored English mode (#45, 27 more spots in a follow-up). In v2 the same symptom came back from another layer: keys that
were invented or not shipped showed as raw `confirm.title` to players, three times in December, with green unit tests each time.

## Facts and rules
1. Server errors carry `code` (UPPER_SNAKE) next to a Vietnamese `error`/`message` kept for logs. The server holds no language state.
   Client: `serverMessage(data)` in `client-v2/src/i18n.ts` → `err.<code lowercase>`, falling back to the server's text.
   Never write `data.error || t(...)`: the server always sends text, so `t()` never runs.
2. System chat goes only through `server/socket/system-chat.js` (`SYS` codes + vars, no sentence) → `sys.<code lowercase>`. Its header holds the
   house syntax; a reconnect or anything the board already shows is not announced.
3. **Every new server `code` needs `err.*`/`sys.*` in both languages** in `client-v2/src/shared/js/i18n.js`.
4. **Where a text lives:** `shared/js/i18n.js` (the big dictionary, also loaded by `standalone/`; the SEO titles in
   `server/seo/` must equal its title keys) or `client-v2/src/texts.ts` `OWN`
   (v2-only texts, wins over the first). Search both for an existing key before adding one; never guess a key name (#597 invented 12).
5. **The build ships only listed keys.** `client-v2/vite.config.ts` cuts `i18n.js` down to `I18N_PREFIXES` + `I18N_KEYS`. A new prefix, or any single
   `seo.*` / `nav.*` / `common.*` key, must be added there. `admin.*` is shipped only to the lazy admin chunk. `OWN` is always shipped.
   Texts in the server's first paint also need `SHELL_KEYS` in `server/v2/shell.js`.
6. `t()` returns the key when missing (truthy), so `t('x') || 'fallback'` is dead code.
7. No hard-coded words in TSX, including one word between two `t()` calls: English says Gomoku, Vietnamese says Caro (#665).
8. Names, chat and club text are user data: never translate, upper-case or decorate them.
9. Unknown user and wrong password both return `INVALID_CREDENTIALS`; do not leak the difference through `code`.

## Symptom -> real cause -> fix
| Symptom | Cause | Fix |
|---|---|---|
| Raw key on the built site, fine in the source | not in `I18N_PREFIXES`/`I18N_KEYS` | rule 5 |
| Raw key everywhere | key does not exist | reuse the existing key (rule 4) |
| Raw `err.xxx` | server code without client keys | rule 3 |
| Vietnamese in English mode | server text shown verbatim, or a literal in TSX | rules 1, 7 |
| "Fixed", yet some remain | sibling files skipped | grep all `text:`/`message:`/`error:` in `server/` |

## Verify before calling it fixed
- `npx jest server/tests/error-codes-i18n-consistency.test.js` (add newly scanned files to its `SERVER_FILES`).
- Vitest loads the **same cut dictionary** as the build, so assert the text, not a test id: `await setLang(l); expect(t(key)).not.toBe(key)` for vi and en
  (`client-v2/tests/confirm-i18n.test.tsx`). `i18n-keys.test.ts` covers only `tournament-modals.tsx`.
- Real browser in English: no dotted key in the DOM, `document.title` included.
- After editing `shared/js/i18n.js`: `node scripts/cache-bust.js --write`.

## Do not use when
Purely visual changes.

## Related
`v2-spa-lifecycle.md`, `appsec-xss-csrf.md` (chat is escaped on the wire), `ui-ux/letter-case.md`, `ui-ux/webx-i18n-l10n.md`; TODO #45 #46 #103 #120 #655 #665.
