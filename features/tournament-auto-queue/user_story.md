# Tournament auto-queue mode (no appointment)

Related: [planning](planning.md) · [state](diagram/state-diagram-auto-queue.md) · [sequence](diagram/uml_diagram/sequence-auto-queue.md) · todo [F561](../../docs/todo/F561-tournament-auto-queue.md)

## User request (2026-12-06, verbatim summary of the prompt)
> Thêm một mode mới: ban tổ chức chọn "tự xếp lần lượt, không hẹn time". Mode này không thay thế hẹn time,
> chỉ là lựa chọn bổ sung khi tạo giải. Hệ thống tự xếp trận và tự đưa người chơi vào phòng. Quyền bắt đầu
> ván vẫn thuộc người chơi. Giữ nguyên các cơ chế hủy khi người chơi không bắt đầu (check-in/no-show) và kết
> thúc đúng hạn. Round Robin: xếp ngay cho người đang rảnh. Swiss: xếp ở đầu mỗi round. Double Elimination:
> xếp khi hai bên đã biết đối thủ và cả hai rảnh.

## Actors
Organizer, Player (entry), Server (TournamentManager assignment pass + deadline sweep).

## Stories
1. As an organizer, I pick "Tự xếp lần lượt" in the create form and see a warning that the event runs
   continuously from start to finish and players do not choose their times.
2. As a player registering, I see the same warning before I confirm.
3. As a player, when I am free and an opponent is free, the server assigns our match and takes me to the
   match room; I press "Sẵn sàng" to start (check-in), the game starts when both did.
4. As a player who does not check in within the grace period, I lose by walkover (opponent present) or the
   match is voided (both absent), exactly like the #554 agreed-time no-show.

## Rules
- Mode lives in `ruleSet.playMode`: `'scheduled'` (default = today) | `'autoQueue'`. Never `'open'`
  (that is RR `scheduleMode`, #550). Team format always `'scheduled'`.
- "Free" = server state only: entry not withdrawn and has no `Ready`/`InProgress` pairing in this tournament.
- A player holds at most one assigned (`Ready`) pairing at a time.
- No time negotiation in this mode: report / confirm / dispute / reschedule are refused (`AUTO_QUEUE_MODE`).

## Hard constraints
- Appointment mode behaviour and every existing test unchanged.
- PairingLifecycle state set unchanged (#550 `Don't`); one new transition function only.
- TimerManager / room-socket untouched (clock still created on both-ready in `markReady`).
