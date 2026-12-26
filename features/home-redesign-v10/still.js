/* Direction A: banner, content, about. */
{ const { L, D, W, fmt, pos, FORMAT, players, members, status, link, play, go, resume, langLink, start, member } = { ...K }
const panel = (w, cls, spec) => link(w[3], `<div class="txt"><div><small class="k">${w[0]}</small><h3>${w[1]}</h3><p>${w[2]}</p></div>${cls ? go(w) : ''}</div><div class="spec">${spec}</div>${cls ? '' : go(w)}`, 'panel ' + cls)
start(`${resume()}
<section class="banner" aria-labelledby="h">${['light', 'dark'].map(m => `<img class="for-${m}" src="assets/still-${m}-2880.webp" srcset="assets/still-${m}-1600.webp 1600w, assets/still-${m}-2880.webp 2880w" sizes="100vw" width="2880" height="1620" alt="">`).join('')}
  <div class="words"><h1 id="h">${L('Cộng đồng cờ Caro<br>trực tuyến', 'The online<br>Gomoku community')}</h1>
    <p class="lead">${L('Thi đấu theo thời gian thực, rèn luyện thế cờ và tranh tài tại các giải đấu. Miễn phí, ngay trên trình duyệt.', 'Play in real time, train with positions and compete in tournaments. Free, right in your browser.')}</p>
    <div class="enter">${play()}<p class="live">${D.online >= D.crowd ? `<span class="dot"></span><b class="num">${fmt(D.online)}</b><span>${W.online}</span>` : `<b class="num">${fmt(D.total)}</b><span>${W.games}${D.online ? `<br>${fmt(D.online)} ${W.online}` : ''}</span>`}</p></div>
    ${member ? '' : `<p class="note">${W.guest}</p>`}</div></section>
<section class="content" aria-labelledby="c"><h2 id="c">${L('Không gian dành cho kỳ thủ', 'A place for players')}</h2><div class="panels">
  ${panel(W.learn, 'wide', `${pos()}<p class="cap"><span class="nm">${L('Đen đi và thắng', 'Black to play and win')}</span><span>${L('Mức độ', 'Level')}: ${D.puzzle.level}</span></p>`)}
  ${panel(W.rank, '', `<ol class="rows">${D.top.slice(0, D.me ? 3 : 4).map(([n, r], i) => `<li><i class="num">${i + 1}</i><span class="nm">${n}</span><b class="num">${fmt(r)}</b></li>`).join('')}${D.me ? `<li class="self"><i class="num">${D.me.rank}</i><span class="nm">${D.me.n}</span><b class="num">${fmt(D.me.r)}</b></li>` : ''}</ol>`)}
  ${panel(W.tour, '', `<ul class="rows">${D.tours.slice(0, 2).map(t => `<li><span class="two"><b class="nm">${t.n}</b><small>${FORMAT[t.f]}</small></span><small style="text-align:right">${players(t.c)}<br>${status(t)}</small></li>`).join('')}</ul>`)}
  ${panel(W.club, 'wide', `<ul class="rows clubs">${D.clubs.map(([n, t, m]) => `<li><span class="tag" aria-hidden="true">${t}</span><b class="nm">${n}</b><small>${members(m)}</small></li>`).join('')}</ul>`)}
</div></section>
<section class="about" aria-labelledby="a"><div class="cols"><div class="what"><h2 id="a">${W.about}</h2><p>${W.pitch}</p>
  <dl class="facts"><div><dt>${W.games}</dt><dd>${fmt(D.total)}</dd></div><div><dt>${W.rankedP}</dt><dd>${fmt(D.ranked)}</dd></div></dl></div>
  <nav aria-labelledby="g"><h3 id="g">${W.rules}</h3><ul>${W.guides.map(([u, t]) => `<li>${link(u, t)}</li>`).join('')}</ul></nav></div>
  <div class="foot"><span>Play3CR</span>${langLink()}</div></section>`) }
