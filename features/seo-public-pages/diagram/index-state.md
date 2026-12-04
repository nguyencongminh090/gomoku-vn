# Index decision per page

Links: [user story](../user_story.md) · [planning](../planning.md)

```mermaid
flowchart TD
  R[Request public page] --> F{entity visible to logged-out?}
  F -- no --> N1[generic meta + noindex]
  F -- yes --> K{kind}
  K -- replay --> RP[specific OG + noindex,follow]
  K -- profile --> P{guest / hide_history / 0 rated games?}
  P -- yes --> PN[specific OG + noindex]
  P -- no --> PI[specific OG + index + sitemap]
  K -- puzzle --> PZ{status approved?}
  PZ -- yes --> PZI[OG text card + index + sitemap]
  PZ -- no --> N1
  K -- tournament --> T{club_id null and status != draft?}
  T -- yes --> TI[OG card + noindex — page needs login, #547]
  T -- no --> N1
```
