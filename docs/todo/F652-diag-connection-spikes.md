# F652 — /diagnostic.html: half-RTT p90 1 s, p99 2.3 s from the owner's PC
**Status:** ✅ CLOSED 2026-12-18 (owner decision). Cause localised to the ISP path to two Cloudflare IPs, origin fast; NOT done: other-network measurement, ISP report, `direct.` route for play.
**Area:** none yet (network path PC → Cloudflare → VPS); `standalone/js/diag/**` for any measurement change
**From:** nguyenminh report 2026-12-18 22:01 (connection verdict red); **Depends:** —

## Problem
Report 41acea97 (Firefox 161, Linux, VN/Biên Hòa): half-RTT p50 116, p90 1001, p99 2299, min 43 ms, jitter 159,
loss 0%, moveConfirm p99 5010 ms (one 5 s move). curl to play3cr.win from the same PC: TCP connect 0.05 s on
half the runs but 0.45 s or 1.0-1.5 s on the rest (SYN-retry pattern); ping to the Cloudflare edge 50% loss.
direct.play3cr.win faster (25-100 ms) but 2 of 12 failed. VPS idle (load 0.3, 1.3 GB free). Cause = path, not the app (not proven).
## Scope
1. Re-run /diagnostic.html with the phone on REAL mobile data (Wi-Fi off) and compare p90; the report's `ip` must differ from the owner's home IP (see the reports).
2. If the other network is clean: ISP/route issue to those two IPs; tell the ISP, no code change; note it and close.
3. If it is also slow: check cloudflared (http2 transport) and the tunnel/edge path on the VPS.
## Results 2026-12-18 (all four reports came from the same home IP; not recorded here, public repo)
| report | half-RTT p50/p90/p99 ms | connection |
|---|---|---|
| nguyenminh, PC Firefox | 116 / 1001 / 2299 | red |
| Ngminh4g, Android | 64 / 244 / 326 | green |
| nguyenminhPC, PC Firefox | 138 / 1318 / 4319 | red |
| Ngminhmobile, Android Samsung Browser | 99 / 481 / 657 | yellow |
| minhPC (23:08 +07), PC Firefox | 43.5 / 204 / 318 | green |
Phone is Wi-Fi, same as the PC (owner confirmed), so no other-network measurement exists yet.
Phone better than PC on the same IP: device/Wi-Fi/browser or timing, not yet separated. "4g" in `net.effectiveType` is a browser estimate, not proof of cellular. 31-62 samples per run: noisy. No other-network measurement exists yet.
## Localised 2026-12-18 ~22:45-23:09 (+07), all from the owner PC, read-only
- Wi-Fi/router clean: 895 pings to 10.0.0.1, 0% loss, max 23 ms; 1.1.1.1 0.2% loss, max 93 ms. 5 GHz -56 dBm, power_save on. <!-- secret-scan:allow public DNS and LAN gateway -->
- www.cloudflare.com and google.com: connect/TTFB ~0.1 s, 0 of 20 slow. play3cr.win: 3-min run TTFB p50 2.2 s, p90 4.8 s, max 9.7 s.
- play3cr.win forced via one Cloudflare IP each (`curl --resolve`): 172.67.162.39 p50 1.1 s, p90 4.1 s; 104.21.15.100 p50 0.28 s, <!-- secret-scan:allow Cloudflare anycast -->
  p90 1.25 s, max 5.3 s; 104.18.2.1 p50 0.16 s, max 0.25 s, 15/15 HTTP 200. So the origin and tunnel are fast; the slow part is <!-- secret-scan:allow Cloudflare anycast -->
  the path from this ISP to 172.67.162.39 / 104.21.15.100. DNS (system, 8.8.8.8, 1.1.1.1) always returns exactly these two. <!-- secret-scan:allow Cloudflare anycast -->
- play3cr.dpdns.org (104.21.11.251, 172.67.150.225): p50 0.57 s, p90 1.4 s. direct.play3cr.win (CloudFront): connect slow 10/20, TTFB p50 0.6 s. <!-- secret-scan:allow Cloudflare anycast -->
- Varies with time: 23:09 re-run p50 0.62 s, p90 1.25 s (was 2.2 / 4.8 s at ~22:45). Peak-hour congestion is a guess.
- Not measured: other ISPs, WebSocket over a long session, in-room latency, the `direct.` route for real play.
## Don't
- Do not change socket timing or timer code on this evidence alone.
## Traps
- loss 0% is not a clean path: TCP retransmits hide loss and show up as RTT spikes.
## Done when
- Second-network report recorded here with the cause named, or the issue fixed and p90 < 200 ms.
