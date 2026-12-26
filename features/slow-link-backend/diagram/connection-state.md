# Connection states of one tab
Code: `client-v2/src/shared/js/socket-client.js`. New since #728 / #731: Quick, the early answer, the `online` edges. See [planning](../planning.md).

```mermaid
stateDiagram-v2
  [*] --> Asking: app starts
  Asking --> Dialing: ticket from the page's head (#731) or from POST /api/socket-ticket
  Asking --> Backoff: request failed
  Dialing --> Live: connect
  Dialing --> Backoff: connect_error
  Live --> Quick: connection lost, leftover ticket (#728)
  Live --> Backoff: connection lost without one, or the server is restarting
  Quick --> Live: connect, 50-400 ms after the loss plus one handshake
  Quick --> Backoff: connect_error
  Backoff --> Asking: 1 s, 2 s, 4 s, 5 s with jitter, from the start of the failed attempt
  Backoff --> Quick: browser says online, ticket still unused
  Backoff --> Asking: browser says online, no ticket
  Live --> Live: session ticket (the next leftover ticket)
```

How a loss is noticed: the browser closes the socket, or the probe every 4 s gets no answer (2.5 s on the direct route, 6 s on Cloudflare), or the
browser says it is back online and the probe runs at once.
