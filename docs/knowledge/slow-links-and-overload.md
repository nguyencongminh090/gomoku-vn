---
name: slow-links-and-overload
description: The known problems of slow links, many clients and a busy server, how large sites and open source solve them, what this repo does about each with measurements, and what was ruled out.
domain: gomoku-vn
tags: performance,slow-link,packet-loss,reconnect,overload,load-shedding,fairness,keep-alive,socket-io
apply_when: "Before a change meant to make the site faster on a slow link or under load: connect / reconnect path, tickets, deadlines, HTTP keep-alive, order of work on the event loop, compression, congestion control, or moving traffic between the Cloudflare and the direct route"
sources: "#728-#732 (2026-12-26), features/slow-link-backend; external sources linked in the tables, read 2026-12-26"
last_reviewed: 2026-12-26
confidence: medium
---
# Slow links and overload

## Why this note exists
Most "make it faster" ideas for this site are either done already or cannot work here, because the lossy part (Vietnam ISP to Cloudflare) is not ours.
Check the row before building. Lab numbers: real server and Chromium, Cloudflare leg 48 ms each way with 15% loss, direct leg 5 ms with 3%, unless a row
says otherwise. Nothing here was measured in production.

## Problems and known solutions
### One server, not enough CPU at that moment
| Problem | Known solution | Here |
|---|---|---|
| Live events and page reads share one thread | Fair treatment is the application's job, work is cut into parts ([Node](https://nodejs.org/en/learn/asynchronous-work/dont-block-the-event-loop)); capacity is split by importance ([Netflix concurrency-limits](https://github.com/Netflix/concurrency-limits), [Google SRE criticality](https://sre.google/sre-book/handling-overload/)) | #730: page reads get 2 ms per loop turn, sockets go in between. 150 people open a page at once: slowest move 211-268 → 55-78 ms, pages p50 207-228 → 135-147 |
| One heavy client starves the others | One queue per flow, equal weight ([Kubernetes API Priority and Fairness](https://kubernetes.io/docs/concepts/cluster-administration/flow-control/)) | #730: clients (IP) take turns. Crawler asking for 1.5 times the capacity: other visitors p50 163-173 → 18-20 ms, move p99 146-158 → 40-46 |
| More work than capacity | Refuse at the door, decided by queueing time and not by CPU: CoDel ([folly](https://github.com/facebook/folly/blob/main/folly/executors/Codel.h)), [WeChat DAGOR](https://arxiv.org/abs/1806.04075) | #730: 503 + `Retry-After` when the expected wait passes 3 s (burst), for new pages also 0.5 s in a line that never empties. At 1.5 times the capacity: move p99 143-161 → 66-71 ms; the price is a "busy, reloads by itself" answer for a quarter of the new pages and p50 640 instead of 200 ms for the reads served |
| Everybody returns in the same second | Jitter ([AWS](https://github.com/aws-samples/aws-arch-backoff-simulator)); no new login for a resumed session ([Discord](https://docs.discord.com/developers/events/gateway)) | #728: 600 clients back after 639 ms instead of 1983, without one ticket request |
| A client that reads too slowly | Drop or disconnect it ([uWebSockets](https://github.com/uNetworking/uWebSockets/blob/master/misc/READMORE.md) `maxBackpressure`, [NATS](https://docs.nats.io/running-a-nats-service/nats_admin/slow_consumers)) | Nothing to build: engine.io closes it after about 45 s; deltas keep the volume low (`broadcast-fanout-perf`) |
| A client that sends too much | Token bucket | Exists: per event #528, 50 packets/s per socket |

### Data on the wire
| Problem | Known solution | Here |
|---|---|---|
| Round trips before a page is live | Run them side by side | #731: the page's first script asks for the ticket. Session ready after the first byte, phone CPU, cached files, p50 / p75: 668 / 737 ms instead of 755 / 892; with a 300 ms round trip 596 / 795 instead of 679 / 1260. The price: first paint 11 ms later (286 → 297, n=60). Server-rendered shell, preloads and `/api/shell` exist |
| Full state sent again and again | Deltas ([Discord](https://discord.com/blog/how-discord-reduced-websocket-traffic-by-40-percent): 35% → 5% of the gateway traffic for passive sessions), load on demand ([Slack Flannel](https://slack.engineering/flannel-an-application-level-edge-cache-to-make-slack-scale)) | Exists: #380-#382, #388, #439, positional moves #522 |
| Packet size | Streaming zstd ([Discord](https://discord.com/blog/how-discord-reduced-websocket-traffic-by-40-percent): 270 → 166 bytes on average) | Not for us: every live packet is under 350 bytes, one TCP segment. Smaller saves traffic but no round trip. HTTP bodies: br / gzip exist |
| Loss on the link itself | QUIC / HTTP3, TLS early data ([Cloudflare 0-RTT](https://developers.cloudflare.com/speed/optimization/protocol/0-rtt-connection-resumption/)), BBR | Browser to Cloudflare: HTTP/3 and 0-RTT are on already (checked 2026-12-26). The rest is not ours, see Ruled out. The way around is the direct route (#415) |

### Connections that break
| Problem | Known solution | Here |
|---|---|---|
| Notice a dead path | Own probe, deadline from the path's own round trip ([RFC 6298](https://www.rfc-editor.org/rfc/rfc6298) for the idea; [Tencent Mars](https://github.com/Tencent/mars) keeps its own heartbeat) | #435, and 2.5 s on the direct route since #728: see the table below |
| Come back after a short drop | Resume with what the last connection left behind ([Discord](https://docs.discord.com/developers/events/gateway) session id + sequence number) | #728: leftover ticket, then full state; see the table below. With Turnstile on, none is issued from 1 h after the last passed challenge (#734) |
| An attempt that hangs | The backoff counts from the start of the attempt ([gRPC](https://github.com/grpc/grpc/blob/master/doc/connection-backoff.md)) | #728: direct route blocked, page live 5.8 s after its socket was created instead of 7.1 (p50, n=8; without loss 4.9 instead of 5.7) |
| Lost or doubled actions | Idempotency key + ack + retry | Exists: `moveId`, ack gap check (`realtime-reliability-resync`) |
| Two paths, one is bad | Start the second after a short delay ([RFC 8305](https://www.rfc-editor.org/rfc/rfc8305) 250 ms; hedged requests, [The Tail at Scale](https://www.barroso.org/publications/TheTailAtScale.pdf)) | One after the other (#415). In parallel is not built: engine.io has no hook for it |
| Proxy and server disagree about idle connections | The server waits longer than every proxy ([Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) 2 min, [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/configure-tunnels/cloudflared-parameters/origin-parameters/) 90 s, [Node](https://nodejs.org/docs/latest-v22.x/api/http.html) 5 s by default) | #729: 125 s. POSTs lost at the moment of closing: 44 of 400 → 0 |
| Requests on a bad route while a good one is open | Use the live long connection when it is up (Mars `stn/src/net_core.cc`, `Task::kChannelBoth`) | #732, owner decision: request p50 105 / p90 600 ms against 11 ms on the socket |

### Reconnect numbers (#728)
From the cut to the board, ms, p50 / p90 / max. Final build, 2026-12-26.
| What happens | Route | Before | After |
|---|---|---|---|
| The socket is cut, the network is fine | direct | 1547 / 2332 / 2852 (n=16) | 314 / 444 / 1266 (16) |
| Same, direct leg 60 ms each way with 5% loss | direct | 2365 / 7044 / 8248 (16) | 855 / 1745 / 2893 (48) |
| Same | Cloudflare | 2764 / 4640 / 5980 (16) | 970 / 1933 / 3626 (16) |
| The path dies without a word | direct | 10705 / 11388 / 11388 (7) | 5204 / 6656 / 6738 (14) |
| 1.5 s without network | direct | 3001 / 5761 / 17175 (16) | 2624 / 4138 / 5239 (48) |
| 1.5 s without network | Cloudflare | 4131 / 8624 / 9353 (14) | 4042 / 7449 / 7450 (14) |
| 3 s without network | direct | 5366 / 7278 / 8977 (14) | 5420 / 6490 / 14958 (14) |
| Wi-Fi off for 3 s (`offline`, `online` events) | Cloudflare | 7694 / 9100 / 12161 (14) | 4808 / 8792 / 15379 (14) |

The gain is large when the network works again at once and small or none when it stays away for a while. Rare 10-17 s cases exist before and after. The one
that was traced: an attempt over Cloudflare kept losing its handshake and sat out the 12 s timeout, which is that long for good reasons
(`realtime-reliability-resync` rule 2).

## Rules
1. A new proxy in front of Node: its idle timeout must stay below `HTTP_KEEP_ALIVE_MS`. A POST lost in that race is not retried by the proxy
   ([Go `net/http`](https://github.com/golang/go/blob/master/src/net/http/transport.go) retries idempotent requests only) and becomes a 502.
2. Only the first attempt after a drop is quick, and it has jitter. Everything after it is the old backoff, counted from the start of the attempt that failed.
   On the direct route the quick attempt gives up after 1.5 s: a lost connection request is repeated after 1, 3 and 7 s, so one that fell into a short outage
   is slower than a new attempt (4 s: p50 3356 ms, 2 s: 3191, 1.5 s: 2624, before #728: 3001).
3. A deadline belongs to a route. Cloudflare answers took up to 4.5 s at peak on a live path, direct ones 9-19 ms; never share one number.
4. In `live-first.js`: writes, tickets and sign-ins never wait; static files wait but are never refused for being late (named folders and files, never "ends in an extension", #733); one client has at most 300 reads waiting; `/api` reads are refused only past 3 s. A page that was let
   in and then lacks its script or data is lost work (DAGOR's "subsequent overload"): turn away the page, not its parts. A new kind of GET that must not wait goes to the first line of the middleware.
5. TLS early data is on, so a GET, HEAD or OPTIONS can be replayed by an attacker: never give one a side effect. A POST never travels as early data, which is
   why the ticket request always costs a full round trip after the handshake (#731).
6. `navigator.onLine`: false is a hint, true proves nothing ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine)). Act on the `online` event, never block on the value.

## Ruled out, with the reason
- **BBR or other TCP settings on the VPS:** the lossy leg ends at Cloudflare's edge, whose sender is not ours; our bodies (≤ 4 KB compressed) fit into the first window.
- **QUIC / HTTP3 to the origin, WebTransport:** the VPS provider blocks UDP, and the tunnel does not carry WebTransport.
- **WebSocket over HTTP/2 ([RFC 8441](https://www.rfc-editor.org/rfc/rfc8441)):** it would save the TCP + TLS handshake of every socket, but Cloudflare does not offer it (checked 2026-12-26).
- **`perMessageDeflate`, `connectionStateRecovery`:** see "Packet size" and `realtime-reliability-resync` rule 13.
- **Service worker navigation preload:** first byte 343 ms with the worker, 337 without: nothing to win.
- **The direct nonce as a ticket:** saves little once #731 hides the request, and lets a cookie-only client reach the handlers (#631).

## Measure it again
- Edge settings: `curl -sI https://play3cr.win/` shows `alt-svc: h3`; `openssl s_client -connect play3cr.win:443 -ign_eof` shows `Max Early Data` above 0.
  WebSocket over HTTP/2: `enableConnectProtocol` in the `remoteSettings` event of Node's `http2.connect('https://play3cr.win')`.
- Links: a private network namespace (`unshare -Urnm`) with `tc netem` on `lo`, one class per proxy port. Add a second interface, else `navigator.onLine` is false.
  Write 0 to `net.ipv4.tcp_syn_linear_timeouts` in it: Linux repeats a connection request every second (4 times), phones and Windows after 1, 3 and 7 s. With
  the Linux default the first version of the quick attempt looked good; with 0 it was slower than before in a short outage.
- A patched build: the server sends `client-v2/dist/encoded/**`, not `dist/assets/**`. Check with `curl --compressed` what a browser really gets.
- Fewer than 20 cuts a minute, else the client is on the fallback route and the quick path is not measured.
- Load: server pinned to one physical core, generators on others, both versions at the same time, then cores swapped. Profile in a separate run.
- At normal load (up to 150 pages/s with 100 games) before and after must be equal: 0.6 ms p50, 10 ms p99.

## Related
`realtime-reliability-resync`, `broadcast-fanout-perf`, `observability-slo`, `vps-production-topology`, `perf-http-caching-cdn`
