// Shared shell for the mockups: colour mode, nav + phone tab bar, screen switcher, render loop.
// A mockup calls Mock.mount({ id, title, list(), reg(done), live() }) — each returns <main> HTML.
window.Mock = (() => {
  const { icon, screen, shot } = window.TD;
  const p = new URLSearchParams(location.search);
  document.documentElement.dataset.mode = p.get('mode') === 'light' ? 'light' : 'dark';
  if (shot) document.documentElement.classList.add('is-shot');
  const url = (s, extra = '') => `?screen=${s}${p.get('mode') ? '&mode=' + p.get('mode') : ''}${extra}`;

  function shell(title) {
    const links = [['Trang chủ', 'house'], ['Phòng', 'door-open'], ['Giải đấu', 'trophy'], ['Xếp hạng', 'ranking'], ['Hội nhóm', 'users-three']];
    return `
      <header class="nav"><span class="nav__logo">Play3<b>CR</b></span>
        <nav class="nav__links" aria-label="Chính">${links.map(([t]) => `<a href="#"${t === 'Giải đấu' ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
        <div class="nav__right"><a class="nav__icon" href="#" aria-label="Đổi giao diện sáng tối" data-mode-toggle>${icon('circle-half')}</a><span class="nav__icon">${icon('chat-circle')}</span><span class="nav__icon">${icon('bell')}</span><span class="nav__me">MA</span></div>
      </header>
      <nav class="tabbar" aria-label="Thanh dưới">${[['Trang chủ', 'house'], ['Phòng', 'door-open'], ['Giải', 'trophy'], ['Xếp hạng', 'ranking'], ['Tôi', 'user-circle']].map(([t, i]) => `<a href="#"${t === 'Giải' ? ' aria-current="page"' : ''}>${icon(i, 'lg')}<span>${t}</span></a>`).join('')}</nav>
      <nav class="mockbar" aria-label="${title}: chọn màn">
        <a href="${url('list')}"${screen === 'list' ? ' aria-current="true"' : ''}>Danh sách</a>
        <a href="${url('reg')}"${screen === 'reg' ? ' aria-current="true"' : ''}>Đăng ký</a>
        <a href="${url('live')}"${screen === 'live' ? ' aria-current="true"' : ''}>Đang đấu</a>
      </nav>`;
  }

  function mount(m) {
    document.title = `${m.id} ${m.title}`;
    let done = window.TD.done;
    const draw = () => {
      const body = screen === 'reg' ? m.reg(done) : screen === 'live' ? m.live() : m.list();
      document.getElementById('app').innerHTML = shell(m.title) + body;
      document.body.classList.toggle('is-done', done);
      document.querySelectorAll('[data-register]').forEach((b) => b.addEventListener('click', () => { done = true; draw(); }));
      document.querySelectorAll('[data-tabs]').forEach(bindTabs);
      document.querySelectorAll('[data-mode-toggle]').forEach((a) => a.addEventListener('click', (e) => {
        e.preventDefault(); const r = document.documentElement; r.dataset.mode = r.dataset.mode === 'light' ? 'dark' : 'light';
      }));
      if (m.after) m.after();
    };
    draw();
  }

  // Generic tabs: [data-tabs] container with [role=tab][data-panel=id]; panels [data-pane=id]. Arrow keys move.
  function bindTabs(root) {
    const tabs = [...root.querySelectorAll('[role=tab]')];
    const show = (t) => {
      tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; });
      document.querySelectorAll(`[data-pane-of="${root.dataset.tabs}"]`).forEach((pane) => {
        pane.hidden = pane.dataset.pane !== t.dataset.panel;
        if (!pane.hidden) { pane.classList.remove('view-in'); void pane.offsetWidth; pane.classList.add('view-in'); }
      });
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => show(t));
      t.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); show(n); }
      });
    });
  }
  return { mount, url };
})();
