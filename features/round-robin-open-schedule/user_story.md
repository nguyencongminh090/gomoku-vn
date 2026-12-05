# Round Robin — open schedule (no rounds)

Related: [planning](planning.md) · [state](diagram/state-diagram-rr-open-schedule.md) · [sequence](diagram/uml_diagram/sequence-rr-open-schedule.md) · todo [F550](../../docs/todo/F550-round-robin-open-schedule.md)

## User request (2026-12-05, verbatim)
> Vì round robin là crossboard, không phải sắp lại số người và cặp sau mỗi trận. Vì vậy, tôi muốn bỏ cơ chế
> tính theo vòng (round). Mục đích: tăng tốc độ, người chơi không cần phải đợi tất cả kết thúc để đánh vòng
> tiếp theo. Ngoài ra, cho phép mọi người hẹn lịch với nhiều đối thủ cùng lúc (không giới hạn). Có thể gọi
> là lên kế hoạch cho để đánh với tất cả đối thủ, thoải mái trong việc lựa chọn thứ tự đối thủ và thời gian chơi.
> Những điều trên được rút ra từ quy tắc đánh theo vòng của Round Robin, do không có sự phụ thuộc bởi các
> điều kiện nên số cặp/đối thủ đã biết trước.

## Actors
Player (entry), Organizer, Server (TournamentManager deadline sweep).

## Stories
1. As a player, when a RR tournament starts I see all N-1 matches at once and can negotiate a time with any opponent.
2. As a player, I can have several matches in Negotiating/Reported/Ready at the same time (no limit).
3. As a player, I play a match as soon as both sides are ready, without waiting for other pairs.
4. As an organizer, I see one cross table filling up in any order; the tournament ends when every pair is terminal.

## Rules
- Pairs = every unordered pair of active entries, generated once at start (N(N-1)/2). No byes.
- No "current round": no gate between pairs; standings/cross table unchanged.
- Scheduling lifecycle per pair is the existing PairingLifecycle (propose -> confirm -> Ready -> check-in).

## Hard constraints
- A player is never in two live games at once (check-in of a 2nd match is refused while one is InProgress).
- Swiss / Double-elim / Team formats are unchanged.
- RR tournaments already running under round mode must finish correctly after deploy.
