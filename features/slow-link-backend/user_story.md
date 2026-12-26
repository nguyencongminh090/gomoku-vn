# Backend that stays usable on a slow link
Owner request, 2026-12-26: "Optimize Backend to improve performance … để web có thể hoạt động trơn tru ngay cả khi đường truyền bị chậm", with the
known problems of big sites (resources, data transfer, many clients) and their existing open-source or published solutions as the guide.

Actors: player on a lossy link (phone, evening peak), visitor who opens pages, many visitors at the same moment (tournament start, crawler, restart), operator.

- As a player, when my connection drops for a moment, my board is back before I notice.
- As a player, when my network returns, the site reconnects at once instead of waiting out a timer.
- As a player, my move is not held up because other people are opening pages.
- As a visitor, I am not held up because one crawler is reading the whole site.
- As a signed-in visitor, a page is live as soon as its script has loaded.
- As the operator, I can see when the server refuses work, and I can switch the new scheduling off without a deploy of old code.

Hard constraints: single node and SQLite; Cloudflare for HTML, JS and REST; the direct port serves socket.io only (#415); every connection needs a
single-use ticket (#631); no change to the move, ack and clock semantics; packet formats unchanged.

See [planning](planning.md), [states](diagram/connection-state.md), [sequences](diagram/uml_diagram/sequence.md) and the catalogue of problems and
known solutions in [slow-links-and-overload](../../docs/knowledge/slow-links-and-overload.md).
