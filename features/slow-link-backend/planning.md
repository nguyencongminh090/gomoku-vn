# Planning: backend for slow links
[User story](user_story.md), [states](diagram/connection-state.md), [sequences](diagram/uml_diagram/sequence.md). The problems, the known solutions
and all measurements: [slow-links-and-overload](../../docs/knowledge/slow-links-and-overload.md).

## Built (branch `feature/slow-link-backend`, off `dev`)
| Item | What | Switch off |
|---|---|---|
| [#728](../../docs/todo/F728-quick-reconnect.md) | One quick reconnect with a ticket already in hand; reconnect on `online`; dead direct path noticed after 2.5 s; no extra wait after an attempt that hung | server: stop sending `session:ticket` |
| [#729](../../docs/todo/B729-http-keep-alive.md) | Node keeps idle HTTP connections longer than the proxies in front of it | - |
| [#730](../../docs/todo/F730-live-first-reads.md) | Page reads take turns behind live play, fair per client, refused when the line is hopeless | `LIVE_FIRST=0` in `.env` |
| [#731](../../docs/todo/F731-early-ticket.md) | The first socket ticket is asked for in the page's head | drop the script tag in `server/v2/shell.js` |

They are independent: any one can be reverted alone. Old clients work with the new server and new clients with the old one.

## Open question for the owner
[#732](../../docs/todo/F732-rest-over-live-socket.md): in Vietnam the socket runs on the fast direct route, but every in-app request still crosses the lossy Cloudflare
leg (p50 105 ms, p90 about 600 ms against 11 ms on the socket). Three ways to use the fast route for them, each moves a boundary set in #415.

## After a deploy, look at
1. `curl localhost:9464/metrics` on the VPS: `readsRefused` should stay 0 on a normal day; `eventLoopMs.max` should fall.
2. Cloudflare's 5xx chart for the zone: fewer single 502s on POST requests outside deploys.
3. `[Socket] Connected` lines that follow a `transport close` of the same user: most within 1 s (before: never under 1 s).
