/* #626 mockup switches: ?state=in|out  ?done=learn,rank,tour,clubs  ?mode=light|dark  ?lang=vi|en */
(function () {
  const q = new URLSearchParams(location.search);
  const out = q.get('state') === 'out';
  const vi = q.get('lang') !== 'en';
  const keys = ['learn', 'rank', 'tour', 'clubs'];
  const done = keys.map((k) => !out && (q.get('done') || '').split(',').includes(k));
  const n = done.filter(Boolean).length;
  const next = vi ? ['Giải bài đầu tiên', 'Chơi ván xếp hạng đầu tiên', 'Đăng ký một giải', 'Vào một hội']
    : ['Solve your first puzzle', 'Play your first rated game', 'Enter a tournament', 'Join a club'];
  const mine = vi ? ['<b>12</b><span>/ 120 bài đã giải</span>', '<b>1.236</b><span>điểm Elo của bạn</span>', '<b>1</b><span>giải bạn đã đăng ký</span>', '<b>1</b><span>hội của bạn</span>']
    : ['<b>12</b><span>/ 120 solved</span>', '<b>1,236</b><span>your Elo</span>', '<b>1</b><span>tournament you entered</span>', '<b>1</b><span>your club</span>'];
  const cols = [...document.querySelectorAll('.c2-five__col')];
  keys.forEach((_, i) => {
    const stone = cols[i].querySelector('.c2-five__stone');
    stone.classList.toggle('is-hollow', !done[i]);
    if (out) return; // guests keep today's public numbers
    const line = cols[i].querySelector('.c2-five__n');
    line.classList.toggle('is-next', !done[i]);
    line.innerHTML = done[i] ? mine[i] : next[i];
  });
  [0, 1, 2].forEach((i) => cols[i].classList.toggle('has-seg', done[i] && done[i + 1]));
  if (n === 4) cols[3].classList.add('has-seg', 'has-seg--open');
  const lead = document.querySelector('#c2-s3 .hr-lead');
  if (out) lead.textContent = vi ? 'Bốn quân đang chờ bạn đặt trên Play3CR.' : 'Four stones are waiting for you on Play3CR.';
  else if (n < 4) lead.textContent = vi ? `Bạn đã đặt ${n}/4 quân. Quân thứ năm là một ván thật.` : `You have placed ${n} of 4 stones. The fifth is a real game.`;
})();
