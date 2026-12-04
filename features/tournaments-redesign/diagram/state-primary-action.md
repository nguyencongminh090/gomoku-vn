# Primary action by state (all five mockups)

Back to [../planning.md](../planning.md). Every mockup shows the same three states so they can be compared.

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Registered: Đăng ký (primary)
  Registered --> Draft: Huỷ đăng ký (quiet link)
  Draft --> Full: seats or deadline reached
  Registered --> Active: organizer starts
  Active --> MyMatchReady: pairing Ready, check-in open
  MyMatchReady --> InMatch: Sẵn sàng (primary), both ready
  InMatch --> Active: match ends (auto-enter navigates today)
  Active --> Spectating: not my match / not entered
  Spectating --> Spectating: Xem nhánh đấu (primary)
  Active --> Completed
  Completed --> [*]
```

| State | Primary | Secondary (quiet) |
|---|---|---|
| Draft, not registered | Đăng ký | none |
| Draft, registered | none (status "Đã đăng ký") | Huỷ đăng ký |
| Draft, full or closed | none | none |
| Active, my match Ready | Sẵn sàng | Xin đổi lịch |
| Active, my match Negotiating | Báo giờ | none |
| Active, I am a spectator | Xem nhánh đấu | Xem trận (per live match) |
| Completed | Xem nhánh đấu | none |
| Organizer, any state | unchanged; behind one "Quản lý" control | |
