/* ---------- The Sleeper list ----------
   This app can only read Sleeper. So the work is done when the owner has made a move there and ticked it here, not before.
   Yellow is what to do, white is what Sleeper has: a tick turns the one into the other. */
/** One move, the way it is made in Sleeper: the slot, who goes in, who comes out. The whole row is the box to tick. */
function moveRow(id, m, i) {
  const p = S.plan[id], slots = LG[id].matchup.current.starters.map((s) => s.slot), to = m.out ? p.line.indexOf(m.out) : -1, from = m.from === 'BN' ? '' : `, from ${SLOT[m.from]}`;
  const out = !m.out ? 'into the empty slot' : `for ${h(full(m.out))}${to >= 0 ? `, who goes to ${SLOT[slots[to]]}` : ''}`;
  return `<li><button class="todo-row" role="checkbox" aria-checked="${m.done}" data-act="tick" data-id="${id}" data-i="${i}" data-k="mv-${id}-${m.at}"><span class="tr-slot">${SLOT[m.slot]}</span><span class="tr-who"><b>${h(full(m.in))}${from}</b><span>${out}</span></span><span class="tr-box">${m.done ? icon('check', 24) : ''}</span></button></li>`;
}
const moveRows = (id) => S.plan[id].moves.map((m, i) => moveRow(id, m, i)).join('');
const listText = (ids) => ids.map((id) => `${LG[id].name}\n${S.plan[id].moves.filter((m) => !m.done).map((m) => `${SLOT[m.slot]}: ${full(m.in)} in${m.from === 'BN' ? '' : ` (from ${SLOT[m.from]})`}, ${m.out ? `${full(m.out)} out` : 'slot was empty'}`).join('\n')}`).join('\n\n');
function setViewStrap() {
  const n = toSet(), next = stories('gameday').find((s) => !isDone(s));
  if (n) return setStrap(n, { cap: 'Copy the list', act: 'copy-list' });
  return l3({ b: listed().length ? 'All set in Sleeper' : 'Nothing on the list', s: next ? `Next: ${next.short}` : 'Nothing else needs you today', cap: next ? 'Next job' : 'Back to Home', act: 'go', d: { to: next ? 'next' : 'home' } });
}
function viewSet(strapOnly) {
  if (strapOnly) return { l3: setViewStrap() };
  const ids = listed(), n = toSet(), W = stageW(), title = n ? `Make ${n === 1 ? 'this move' : `these ${words[n] || n} moves`} in Sleeper` : ids.length ? 'Sleeper has it all' : 'Nothing to set in Sleeper';
  const stage = `<section class="stage setv"><p class="strip"><span class="who"><b>${n ? `${span(minsToLock())} until lineups lock` : 'Sunday'}</b></span>${SAMPLE}</p>
    <h1 aria-label="${title}">${fitBlock(title, W, { sizes: wide() ? [84, 76, 68] : short() ? [40, 36, 32] : [54, 50, 46, 42], lines: 2, min: 66, max: 128 })}</h1><p class="set-say">${n ? 'We cannot change Sleeper for you. Make each move there, then tick it here. The list stays until you do.' : ids.length ? 'Tap a row again if one of them is not in Sleeper after all.' : 'When you use a lineup, its moves wait here until Sleeper has them.'}</p></section>`;
  const blocks = ids.map((id) => { const l = LG[id], k = leftIn(id), st = lineupState(l); return `<section class="set-l" data-l="${col(id)}"><header>${mark(col(id), 'mk-l')}<h2>${h(l.name)}<span>${k ? `${k} to set, ${plus(st.gain)} to win` : `${Cap(odds(st.win))} to win`}</span></h2><button class="off-b" data-act="drop" data-id="${id}" data-k="drop-${id}" aria-label="Take ${h(l.name)} off the list">Take off</button></header><ul>${moveRows(id)}</ul></section>`; }).join('');
  return { l3: setViewStrap(), html: `<div class="split">${stage}<div class="detail set-d">${blocks}</div></div>` };
}
/** A tick is the moment the white line moves. */
function tick(el) {
  const id = el.dataset.id, p = S.plan[id], m = p?.moves[+el.dataset.i]; if (!m) return;
  m.done = !m.done; leftIn(id) ? delete S.did[id] : p.must || (S.did[id] = p.title);
  const n = toSet(); render({ pen: false, rise: true }); say(`${full(m.in)} ${m.done ? 'is in Sleeper' : 'is back on the list'}. ${n ? `${n} to set.` : 'All set.'}`);
}
VIEW.set = {
  html: viewSet,
  act: {
    tick,
    drop: (el) => { const l = LG[el.dataset.id]; drop(l.id); render({ pen: false }); say(`${l.name} is off the list. Nothing changed in Sleeper.`); },
    'copy-list': (el) => { const ids = S.view === 'lineup' ? [S.league] : listed().filter(leftIn); copy(listText(ids), el); },
  },
};
