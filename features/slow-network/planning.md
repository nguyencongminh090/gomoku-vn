# Delivery plan
1. Measure a cold load and dashboard CPU. Precompress hashed assets off the VPS and reuse the existing shell endpoint.
2. Reuse the lossless move history codec for opt-in unicast snapshots. Full JSON stays available for old tabs and unsupported positions.
3. Use ordered move acknowledgements to recover gaps. Exercise actual reconnect, packet loss and the fallback paths.
No open product questions. Rollback works in either order because the client also reads plain JSON and the server checks capability.

[Story](user_story.md) · [Flow](diagram/uml_diagram/recovery.md) · [States](diagram/state.md)
