/* Direction B: banner with a printed game record, the register of features, about. */
{ const { pos, L, D, W, fmt, line, FORMAT, players, members, link, play, go, resume, langLink, start, member } = K
/* the last finished game as a book diagram: every stone carries its move number, the winning five is in the accent */
const record = m => { const N = 15, S = 12, c = v => 14 + v * S, end = c(N - 1), won = new Set(line(m).map(p => p.join())); let d = ''
  for (let i = 1; i < N - 1; i++) d += `M${c(i)} ${c(0)}V${end}M${c(0)} ${c(i)}H${end}`
  let co = ''; for (let i = 0; i < N; i++) co += `<text class="co" x="${c(i)}" y="5.4">${'ABCDEFGHIJKLMNO'[i]}</text><text class="co" x="4.2" y="${c(i) + 1.8}">${N - i}</text>`
  return `<svg viewBox="0 0 ${end + 8} ${end + 8}" role="img" aria-label="${L(`Kỳ phổ ván ${D.last.black} gặp ${D.last.white}, ${m.length} nước`, `Record of ${D.last.black} against ${D.last.white}, ${m.length} moves`)}"><path class="g" d="${d}"/><rect class="e" x="${c(0)}" y="${c(0)}" width="${end - c(0)}" height="${end - c(0)}"/><g aria-hidden="true">${co}${m.map(([x, y], i) => { const k = won.has(x + ',' + y) ? 'v' : i % 2 ? 'w' : 'b'; return `<circle class="${k}" cx="${c(x)}" cy="${c(y)}" r="5.25"/><text class="n ${k}" x="${c(x)}" y="${c(y) + 2}">${i + 1}</text>` }).join('')}</g></svg>` }
const entry = (w, x) => link(w[3], `<span class="k">${w[0]}</span><div class="t"><h3>${w[1]}</h3><p>${w[2]}</p>${go(w)}</div><div class="x">${x}</div>`, 'entry')
const rooms = [L('Phòng', 'Rooms'), L('Thi đấu trực tiếp', 'Play live'), L('Mở phòng để mời bạn bè hoặc tham gia phòng đang chờ đối thủ.', 'Open a room and invite a friend, or join one that is waiting for an opponent.'), '/#rooms', L('Xem danh sách phòng', 'View the rooms')]
const count = dot => `<div>${dot}<dt>${W.online}</dt><dd class="num">${fmt(D.online)}</dd></div>`
start(`${resume()}
<section class="banner" aria-labelledby="h"><div class="words"><h1 id="h">${L('Nền tảng thi đấu cờ Caro trực tuyến', 'The online platform for competitive Gomoku')}</h1>
    <p class="lead">${L('Thi đấu theo thời gian thực, rèn luyện thế cờ và tranh tài tại các giải đấu. Miễn phí, ngay trên trình duyệt.', 'Play in real time, train with positions and compete in tournaments. Free, right in your browser.')}</p>
    <div class="enter">${play()}${member ? '' : `<p>${W.guest}</p>`}</div></div>
  <figure class="fig">${record(D.last.m)}<figcaption><span class="nm">${L('Ván mới nhất', 'Latest game')}: ${D.last.black}, ${D.last.white}</span>${link('/replay', L('Xem lại', 'Replay'), 'go')}</figcaption></figure></section>
<dl class="figures">${D.online >= D.crowd ? count('<span class="dot"></span>') : ''}<div><dt>${W.games}</dt><dd class="num">${fmt(D.total)}</dd></div><div><dt>${W.rankedP}</dt><dd class="num">${fmt(D.ranked)}</dd></div>${D.online && D.online < D.crowd ? count('') : ''}</dl>
<section class="content" aria-labelledby="c"><h2 id="c">${L('Không gian dành cho kỳ thủ', 'A place for players')}</h2>
  ${entry(rooms, `<ul class="rows">${[[L('Luật 1', 'Freestyle'), L('Từ năm quân liên tiếp trở lên', 'Five or more in a row')], [L('Luật 2', 'Caro'), L('Năm quân không bị chặn hai đầu', 'Five not blocked at both ends')], [L('Tiêu chuẩn', 'Standard'), L('Đúng năm quân liên tiếp', 'Exactly five in a row')], ['Renju', L('Đen có nước cấm 3-3, 4-4', 'Black may not play 3-3 or 4-4')]].map(([t, d]) => `<li><span class="nm">${t}</span><small>${d}</small></li>`).join('')}</ul>`)}
  ${entry(W.learn, `<div class="ex">${pos()}<p><b>${D.puzzle.n}</b><br>${L('Mức độ', 'Level')}: ${D.puzzle.level}<br>${L('Đen đi và thắng', 'Black to play and win')}</p></div>`)}
  ${entry(W.rank, `<ol class="rows">${D.top.slice(0, 3).map(([n, r], i) => `<li><i class="num">${i + 1}</i><span class="nm">${n}</span><span class="num">${fmt(r)}</span></li>`).join('')}${D.me ? `<li class="self"><i class="num">${D.me.rank}</i><span class="nm">${D.me.n}</span><span class="num">${fmt(D.me.r)}</span></li>` : ''}</ol>`)}
  ${entry(W.tour, `<ul class="rows">${D.tours.map(t => `<li><span class="nm">${t.n}</span><small class="f">${FORMAT[t.f]}</small><small class="r">${players(t.c)}</small></li>`).join('')}</ul>`)}
  ${entry(W.club, `<ul class="rows">${D.clubs.map(([n, , m]) => `<li><span class="nm">${n}</span><small>${members(m)}</small></li>`).join('')}</ul>`)}
</section>
<section class="about" aria-labelledby="a"><h2 id="a">${W.about}</h2><p class="what">${W.pitch}</p><nav aria-labelledby="g"><h3 id="g">${W.rules}</h3><ul>${W.guides.map(([u, t]) => `<li>${link(u, t)}</li>`).join('')}</ul></nav></section>
<div class="foot"><span>Play3CR</span>${langLink()}</div>`) }
