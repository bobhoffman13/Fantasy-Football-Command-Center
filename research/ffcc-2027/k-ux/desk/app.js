(function () {
  const C = window.Calc, W = window.Draw, V = window.Views, { D, P, LG } = C;
  const app = document.getElementById('app');
  const DEST = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['team', 'Team'], ['trade', 'Trade'], ['draft', 'Draft'], ['player', 'Player']];
  const S = { screen: 'home', moment: 'gameday', plan: Object.fromEntries(LG.map((l) => [l.id, C.current(l)])) };
  S.isDone = (c) => S.plan[c.league].includes(c.start) && !S.plan[c.league].includes(c.sit);
  S.waiting = (l) => C.allCalls.filter((c) => (!l || c.league === l.id) && !c.locked && !c.fragile && !S.isDone(c)).sort((a, b) => b.win - a.win);
  app.innerHTML = `<main class="page" id="page"></main><nav class="index" aria-label="Destinations">${DEST.map(([k, n]) => `<button data-go="${k}">${n}</button>`).join('')}</nav>`;
  const page = document.getElementById('page');
  function render() {
    const v = (V[S.screen] || V.home)(S);
    page.innerHTML = v.top + v.main.join('') + v.margin.join('');
    document.querySelectorAll('.index button').forEach((b) => (b.dataset.go === S.screen ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  }
  window.__go = (n) => { S.screen = n; render(); scrollTo(0, 0); };
  document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) window.__go(g.dataset.go); });
  render();
})();
