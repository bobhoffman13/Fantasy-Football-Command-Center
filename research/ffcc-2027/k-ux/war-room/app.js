// War Room, the seven boards. Each screen function returns HTML; ACT holds everything a tap can do.
(function () {
  const { F, P, L, byId, row, first, last, short, POS, POS_ONE, POS_MANY, NOW, clock, hhmm, windows, SLOT_NAME, D, pros, ME } = M;
  const { $, $$, calm, desk, word, ord, pct, chance, chanceSay, n1, k, signed, list, em, dot, key, magnet, say, pencil, readMarks, drawMarks, snapshot, readPlaces, glide, fly, slide } = UI;
  const board = $('#board'), tray = $('#tray'), ledge = $('#ledge'), toast = $('#toast'), live = $('#live'), sheet = $('#sheet');

  // ---------- state ----------
  const S = {
    screen: 'home', from: 'home', moment: 'gameday', league: L[0].id, lens: 'game', allShared: false,
    lineups: Object.fromEntries(L.map((l) => [l.id, M.startLineup(l)])), before: {}, copied: {}, lift: null,
    later: [], sent: {}, first: null, trade: { after: false, pick: true, w: 0.6 }, plan: 'Rebuild',
    player: F.intel[0].id, week: 9, month: 23,
    d: { made: D.script.slice(0, D.startAt), got: [], sel: null, run: true, left: D.clockSeconds, wait: false, note: '' },
  };
  const DEST = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['team', 'Team'], ['trade', 'Trade'], ['draft', 'Draft'], ['player', 'Player']];
  const cur = (l) => S.lineups[l.id], best = (l) => M.bestOpen(l, cur(l)), mv = (l) => M.moves(l, cur(l), best(l));
  const winNow = (l) => M.win(l, cur(l)), winBest = (l) => M.win(l, best(l));
  // Biggest gain first, weighted by how much one win still changes that team's playoff chance.
  const ranked = () => L.map((l) => ({ l, n: mv(l).swaps.length, gain: winBest(l) - winNow(l) })).filter((x) => x.n).sort((a, b) => b.gain * M.stakes(b.l) - a.gain * M.stakes(a.l)).map((x) => x.l);
  const seg = (name, now, opts) => `<div class="seg" role="group" aria-label="${name}">${opts.map(([v, t]) => `<button type="button" data-act="seg" data-seg="${name}" data-v="${v}" aria-pressed="${v === now}">${t}</button>`).join('')}</div>`;
  const page = (cls, head, main, side, dock) => `<div class="scr scr-${cls}"><header>${head}</header><div class="wall">${main}</div><aside>${dock ? `<div class="dock">${dock}</div>` : ''}${side}</aside></div>`;
  const val = (r) => (S.moment === 'gameday' && (r.status === 'Out' || r.status === 'Bye') ? r.status : null);
  const statusOf = (r) => (S.moment === 'gameday' ? r.status : '');
  const poss = (n) => `${n}'s`;

  // ---------- home ----------
  function draftSay() {
    const i = S.d.made.length, up = D.order[i] && D.order[i].team === ME, at = M.nextMine(i);
    if (at === undefined) return { h: 'Harbor drafted. Now plan the summer', p: 'All four of your rookie picks are in.', dock: 'See your draft', what: 'All four picks are in.' };
    return { h: up ? 'You are on the clock in Harbor' : at - i === 1 ? 'Your pick is next in Harbor' : `Harbor: your pick is ${word(at - i, true)} away`, label: D.order[at].label };
  }
  const homeY = (v) => ((91 - v) / 68) * 100; // 23% to 91% covers every league here with room for a magnet
  function home() {
    const gd = S.moment === 'gameday', order = ranked(), swaps = L.reduce((n, l) => n + mv(l).swaps.length, 0), fav = L.filter((l) => winNow(l) > 50).length, ds = draftSay();
    const y = homeY, ry = (rank, of) => 19 + ((rank - 1) / (of - 1)) * 70;
    const lines = gd ? [[75, '75%'], [50, 'Even', 1], [25, '25%']].map(([v, t, m]) => `<div class="line${m ? ' major' : ''}" style="top:${y(v)}%"><span>${t}</span></div>`) : [[1, 'First', 1], [6.5, 'Middle'], [12, 'Last']].map(([r, t, m]) => `<div class="line${m ? ' major' : ''}" style="top:${ry(r, 12)}%"><span>${t}</span></div>`);
    const focus = gd ? order[0] : byId[D.league];
    const cols = L.map((l) => {
      const loopIt = focus === l ? ' data-loop=".disc,.ring,.ring span" data-pad="6"' : '';
      if (gd) {
        const a = winNow(l), b = winBest(l), n = mv(l).swaps.length;
        return `<button type="button" class="lg" data-act="open-lineup" data-id="${l.id}"${loopIt} aria-label="${short(l)}: ${pct(a)} to beat ${l.matchup.opponent}${n ? `, ${pct(b)} with your best lineup, ${n} ${n > 1 ? 'swaps' : 'swap'} to make` : ', lineup set'}">${n ? `<i class="ring" style="top:${y(b)}%"><span>${pct(b)}</span></i>` : ''}<i class="disc" data-k="disc:${l.id}" style="top:${y(a)}%">${pct(a)}</i></button>`;
      }
      if (l.type !== 'dynasty') return `<div class="lg"><i class="parked"></i></div>`;
      const a = ry(l.strengthRank, l.of), b = ry(l.valueRank, l.of);
      return `<button type="button" class="lg" data-act="open-team" data-id="${l.id}"${loopIt} aria-label="${short(l)}: strength ${ord(l.strengthRank)} of ${l.of}, roster value ${ord(l.valueRank)}"><i class="ring${b > a ? ' low' : ''}" style="top:${b}%"><span>${ord(l.valueRank)}</span></i><i class="disc" data-k="disc:${l.id}" style="top:${a}%">${ord(l.strengthRank)}</i></button>`;
    });
    const foot = L.map((l) => {
      if (gd) { const n = mv(l).swaps.length; return `<div><b>${short(l)}</b>vs ${l.matchup.manager}<span class="only-wide"> of ${l.matchup.opponent}</span><strong>${n ? `${n} ${n > 1 ? 'swaps' : 'swap'}` : 'Set'}</strong></div>`; }
      if (l.type !== 'dynasty') return `<div><b>${short(l)}</b>No roster until the next draft</div>`;
      const firsts = l.picks.filter((p) => p.round === 1 && p.season === 2028).length, up = l.valueRank < l.strengthRank;
      return `<div><b>${short(l)}</b>${up ? 'Built for later' : 'Built for now'}<strong>${word(firsts)} 2028 ${firsts > 1 ? '1sts' : '1st'}</strong></div>`;
    });
    const mins = M.firstKick.at - NOW;
    const head = `<div class="top"><h1>${gd ? `Favored in ${word(fav, true)} of five` : ds.h}</h1></div>
      <p class="lede">${gd ? `First kickoff in ${mins} minutes. ${swaps ? `${word(swaps)} ${swaps > 1 ? 'swaps' : 'swap'} would help.` : 'Every lineup is as good as it gets.'}` : 'Two bigger decisions can wait until the rookie draft is over.'}</p>
      <div class="tools">${seg('moment', S.moment, [['gameday', 'Game day'], ['offseason', 'Offseason']])}<button type="button" class="link" data-act="theme">${isDark() ? 'Lights on' : 'Dim the room'}</button></div>`;
    const legend = gd ? '<p class="legend home-key"><span><i class="k-disc"></i>Win chance now</span><span><i class="k-ring"></i>With your best lineup</span></p>' : '<p class="legend home-key"><span><i class="k-disc"></i>Strength this season</span><span><i class="k-ring"></i>Roster value, so the future</span></p>';
    const main = `<section class="stage hang" aria-label="${gd ? 'Win chance in each league, higher is better' : 'League rank in each league, higher is better'}"><div class="plot">${lines.join('')}<div class="five">${cols.join('')}</div></div><div class="five feet">${foot.join('')}</div></section>${legend}
      <p class="fine" style="margin-top:8px">${F.notice}</p>${shared(gd)}`;
    let dock;
    if (gd && order.length) { const l = order[0], n = mv(l).swaps.length; dock = `<div><h2>Start with ${short(l)}</h2><p>${word(n)} ${n > 1 ? 'swaps' : 'swap'}: ${pct(winNow(l))} becomes ${pct(winBest(l))}. ${stakeSay(l)}</p></div><button type="button" class="btn" data-act="go" data-id="next">See the ${n > 1 ? 'swaps' : 'swap'}</button>`; }
    else if (gd) dock = `<div><h2>All five lineups are set</h2><p>One thing left: the trade with ${F.trade.partner.manager}, before the deadline in 9 days.</p></div><button type="button" class="btn" data-act="go" data-id="trade">Look at the trade</button>`;
    else dock = ds.label ? `<div><h2>Pick ${ds.label} is yours</h2><p>${offPick()}</p></div><button type="button" class="btn" data-act="go" data-id="draft">Open the draft board</button>` : `<div><h2>Next: ${last(F.trade.get[0].id)}</h2><p>${ds.what}</p></div><button type="button" class="btn" data-act="go" data-id="trade">Look at the trade</button>`;
    const rest = jobs().slice(gd ? 1 : 0), side = rest.length ? `<section class="only-wide"><h2>${gd ? 'Then' : 'On your list'}</h2>${queue(rest)}</section>` : '';
    return page('home', head, main, side, dock);
  }
  function stakeSay(l) { const p = l.playoffPct; return p > 35 && p < 65 ? `At ${l.record}, its playoff chance is a coin flip, so this game counts most.` : p >= 65 ? `At ${l.record} the playoffs look safe, so this is about seeding.` : `At ${l.record} a win changes little, but the swap is free.`; }
  function offPick() { const a = advice(); if (!a.list.length) return ''; const t = a.list[0].p; return `${t.name} is the one to hope for: a tier ${t.tier} ${POS_ONE[t.pos]}${D.needs[t.pos] !== 'Set' ? `, and you are ${D.needs[t.pos].toLowerCase()} there` : ''}.`; }
  function shared(gd) {
    const all = F.exposure.map((e) => ({ id: e.id, ex: M.exposure(e.id, S.lineups) })), show = all.slice(0, S.allShared ? 10 : 4);
    const both = all.find((e) => e.ex.some((x) => x.role === 'faces') && e.ex.filter((x) => x.role === 'starts').length > 1);
    const NAME = { starts: 'Starts', bench: 'Bench', taxi: 'Taxi', faces: 'Against' };
    return `<section class="share-wrap"><h2>Players you share</h2><p class="lede">${gd && both ? `You start ${last(both.id)} in ${word(both.ex.filter((x) => x.role === 'starts').length, true)} leagues and face him in ${short(both.ex.find((x) => x.role === 'faces').l)}.` : 'Same columns as above: one per league.'}</p>
      <ul class="share">${show.map(({ id, ex }) => `<li><button type="button" class="who" data-act="player" data-id="${id}"><b>${last(id)}</b><span>${first(id)}, ${P[id].pos}</span><span class="cnt">${ex.filter((x) => x.r).length} teams</span></button><div class="five">${ex.map((x) => (x.role && (gd || x.role !== 'faces') ? `<span class="role ${gd ? x.role : 'starts'}">${gd ? NAME[x.role] : 'Yours'}</span>` : '<span></span>')).join('')}</div></li>`).join('')}</ul>
      <button type="button" class="link" data-act="shared">${S.allShared ? 'Show fewer' : 'Show all ten'}</button></section>`;
  }

  // ---------- next ----------
  function jobs() {
    let all;
    if (S.moment === 'gameday') { all = ranked().map((l) => ({ id: `lineup:${l.id}`, kind: 'lineup', l, min: 1, name: swapTitle(l), sub: `${pct(winNow(l))} to ${pct(winBest(l))}` })); if (!S.sent.trade) { const a = F.actions.gameday.find((x) => x.id === 'trade'); all.push({ id: 'trade', kind: 'trade', l: byId[a.league], min: a.minutes, name: a.title, sub: a.due }); } }
    else all = F.actions.offseason.filter((a) => !S.sent[a.id] && !(a.id === 'pick' && M.nextMine(S.d.made.length) === undefined)).map((a) => ({ id: a.id, kind: a.id, l: byId[a.league], min: a.minutes, name: a.id === 'pick' ? `Pick at ${D.order[M.nextMine(S.d.made.length)].label}` : a.id === 'window' ? 'Commit to the rebuild' : a.title, sub: a.due }));
    const rank = (j) => (S.first === j.id ? -1 : S.later.indexOf(j.id) + 1);
    return all.map((j, i) => [j, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]);
  }
  const queue = (js) => `<div class="queue">${js.map((x) => `<button type="button" class="job" data-k="job:${x.id}" data-act="promote" data-id="${x.id}"><b>${short(x.l)}</b><span>${x.name}</span><small>${x.sub}</small><time>${x.min} min</time></button>`).join('')}</div>`;
  const swapTitle = (l) => { const s = mv(l).swaps; return s.length > 1 ? `${last(s[0].start)} and ${last(s[1].start)} in` : s.length ? `${last(s[0].start)} in for ${last(s[0].sit)}` : 'Set'; };
  function sitSay(l, S1, id) {
    const s = M.ifSits(l, S1, id), r = row(l, id), n = last(id), gone = s.sub ? `${last(s.sub)} goes in and you lose ${n1(s.cost)} points` : 'nobody on your bench plays late enough to replace him';
    const safe = s.early && !s.out ? ` ${last(s.early)} (${n1(row(l, s.early).proj)}) is the safer start, but only before ${hhmm(clock(row(l, s.early).kick))}.` : '';
    return s.out ? `${n} is questionable, and the inactive list for his ${hhmm(clock(r.kick))} game came out at ${hhmm(s.news)}. Check it first. If he is out, ${gone}.` : `${n} is questionable. The inactive list comes out at ${hhmm(s.news)}. If he is on it, ${gone}.${safe}`;
  }
  function swapRows(l) {
    const b = best(l), m = mv(l);
    return `<div class="swap-head"><span></span><span>Goes in</span><span>Comes out</span></div><div data-loop=".goes" data-pad="7">${m.swaps.map((s) => { const slot = b.find((x) => x.id === s.start).slot, i = row(l, s.start), o = s.sit && row(l, s.sit); return `<div class="swap"><b>${SLOT_NAME[slot]}</b><div class="col goes">${magnet({ id: s.start, k: `n:${s.start}`, name: last(s.start), sub: first(s.start), val: n1(i.proj), st: i.status, say: `${say(s.start)} goes in, ${n1(i.proj)} projected` })}</div><div class="col">${o ? magnet({ id: s.sit, k: `n:${s.sit}`, name: last(s.sit), sub: first(s.sit), val: n1(o.proj), st: o.status, cls: 'bench', attr: 'data-strike', say: `${say(s.sit)} comes out, ${n1(o.proj)} projected` }) : ''}</div></div>`; }).join('')}</div>`;
  }
  function next() {
    const js = jobs(), j = js[0], done = L.filter((l) => S.copied[l.id]);
    const total = js.reduce((s, x) => s + x.min, 0);
    if (!j) return page('next', `<h1>Nothing left to decide</h1><p class="lede">${S.moment === 'gameday' ? 'Every lineup is set and the trade offer is with you in Sleeper.' : 'Nothing has a deadline right now.'}</p>`, doneList(done), record(), '');
    let head, main, dock, extra = '';
    if (j.kind === 'lineup') {
      const l = j.l, b = best(l), m = mv(l), pts = M.r1(M.total(l, b) - M.total(l, cur(l))), qs = m.swaps.map((s) => s.start).filter((id) => row(l, id).status === 'Questionable'), late = M.tooLate(l, cur(l));
      head = `<h1>${short(l)} ${done.length ? 'next' : 'first'}</h1><p class="lede">${stakeSay(l)}</p>`;
      main = `<section class="stage move">${swapRows(l)}</section>
        <div class="facts"><div><b>+${n1(pts)}</b>projected points</div><div><b>${pct(winNow(l))} to ${pct(winBest(l))}</b>win chance</div><div><b>${M.firstKick.at - NOW} min</b>until these lock</div></div>
        <ul class="why">${qs.map((id) => `<li>${sitSay(l, b, id)}</li>`).join('')}${m.helpful.length ? `<li>${list(m.helpful.map((s) => last(s.id)))} ${m.helpful.length > 1 ? 'move' : 'moves'} to ${m.helpful.length > 1 ? 'flexible spots' : SLOT_NAME[m.helpful[0].to]}. Same points, but a spot stays open for the later games.</li>` : ''}${late.map((x) => `<li>${last(x.id)} would have been better still, but his game was Thursday.</li>`).join('')}<li>${F.actions.gameday[0].unknown}</li></ul>`;
      extra = `<h2>What gets copied</h2><ol class="sheet">${b.map((s) => { const fresh = m.swaps.some((x) => x.start === s.id), slid = m.slides.some((x) => x.id === s.id); return `<li><span>${SLOT_NAME[s.slot]}</span><div class="col">${magnet({ id: s.id, k: `c:${s.id}`, name: last(s.id), sub: `${first(s.id)}${fresh ? ', new' : slid ? ', moved here' : ''}`, val: n1(row(l, s.id).proj), st: row(l, s.id).status, cls: fresh ? '' : 'bench' })}</div></li>`; }).join('')}</ol>`;
      dock = `<div class="row"><button type="button" class="btn" data-act="copy-lineup" data-id="${l.id}">Copy lineup and open Sleeper</button>${js.length > 1 ? `<button type="button" class="btn quiet" data-act="later" data-id="${j.id}">Later</button>` : ''}</div>`;
    } else if (j.kind === 'trade') {
      const t = F.trade, g = t.give[0].id, r = t.get[0].id, d = M.deal(true);
      head = `<h1>Ask ${t.partner.manager} for ${last(r)}</h1><p class="lede">${j.l.name}. ${S.moment === 'gameday' ? 'The deadline is in 9 days, so there is time to talk.' : 'Best done before the rookie draft.'}</p>`;
      main = `<section class="stage move"><div class="swap-head"><span></span><span>You get</span><span>You give</span></div><div class="swap"><b>With ${t.partner.manager}</b><div class="col" data-loop data-pad="5">${magnet({ id: r, name: last(r), sub: first(r), val: P[r].pos })}</div><div class="col">${magnet({ id: g, name: last(g), sub: first(g), val: P[g].pos, cls: 'ours' })}</div></div><div class="swap"><b></b><div></div><div class="col">${magnet({ id: 'pick', name: '2028 2nd', sub: 'your own', cls: 'ours', act: 'go', attr: 'data-to-screen', say: 'Your 2028 second round pick' })}</div></div></section>
        <div class="facts"><div><b>${signed(d.you.points, 1)}</b>points a week</div><div><b>${signed(d.you.future)}</b>value in two years</div><div><b>${signed(d.you.market)}</b>market value today</div></div>
        <ul class="why">${t.why.slice(0, 2).map((w) => `<li>${w}</li>`).join('')}<li>${t.unknown[0]}</li></ul>`;
      extra = `<h2>The message</h2><p class="note">${message()}</p>`;
      dock = `<div class="row"><button type="button" class="btn" data-act="go" data-id="trade">Open the trade board</button>${js.length > 1 ? `<button type="button" class="btn quiet" data-act="later" data-id="${j.id}">Later</button>` : ''}</div>`;
    } else if (j.kind === 'pick') {
      const a = advice(), top = a.list.slice(0, 3), up = a.up;
      head = `<h1>${up ? `On the clock at ${D.order[a.pick - 1].label}` : `You pick next at ${D.order[a.pick - 1].label}`}</h1><p class="lede">${j.l.name}, rookie draft. Three names worth taking, best first.</p>`;
      main = `<section class="stage move"><div class="trio">${top.map((x, i) => `<div class="col"${i ? '' : ' data-loop data-pad="5"'}>${proMagnet(x.p, a, { act: 'go', id: 'draft' })}</div>`).join('')}</div></section><p class="fine" style="margin-top:12px">${up ? 'Number: chance he lasts to your next pick.' : `Number: chance he is still there at ${D.order[a.pick - 1].label}.`}</p>
        <ul class="why"><li>${offPick()}</li><li>${F.actions.offseason[0].unknown}</li></ul>`;
      dock = '<div class="row"><button type="button" class="btn" data-act="go" data-id="draft">Open the draft board</button></div>';
    } else {
      const l = j.l, o = F.outlook, reb = o.plans.find((p) => p.name === 'Rebuild'), now = o.plans[0];
      head = `<h1>Commit to the rebuild in ${short(l)}</h1><p class="lede">${l.record} last season, ${ord(l.strengthRank)} of ${l.of} in strength, average age ${n1(l.avgAge)}. The roster is already young. The plan should match it.</p>`;
      main = `<section class="move">${outlook('Rebuild')}</section><ul class="why"><li>By ${o.years[2]} a rebuild gives about ${reb.title[2]}% to win it all, against ${now.title[2]}% for going all in now. Both ranges are wide.</li><li>${word(l.picks.filter((p) => p.round === 1).length)} first-round picks over three years already point this way.</li><li>Not known: ${F.actions.offseason[2].unknown.charAt(0).toLowerCase()}${F.actions.offseason[2].unknown.slice(1)}</li></ul>`;
      extra = picks(l);
      dock = `<div class="row"><button type="button" class="btn" data-act="open-team" data-id="${l.id}">Open ${poss(short(l))} board</button>${js.length > 1 ? `<button type="button" class="btn quiet" data-act="later" data-id="${j.id}">Later</button>` : ''}</div>`;
    }
    const rest = js.slice(1);
    const side = `${rest.length ? `<section><h2>Behind it</h2><p class="lede">${word(rest.length)} more, about ${total - j.min} minutes in all.</p>${queue(rest)}</section>` : ''}${doneList(done)}${record()}`;
    return page('next', head, `<div>${main}</div>${extra ? `<div class="only-wide extra">${extra}</div>` : ''}`, side, dock);
  }
  function doneList(done) { return done.length || S.sent.trade ? `<section><h2>Waiting for you in Sleeper</h2><div class="queue">${done.map((l) => `<button type="button" class="job done" data-k="job:lineup:${l.id}" data-act="open-lineup" data-id="${l.id}"><b>${short(l)}</b><span>Lineup copied</span><small>${pct(winNow(l))} once it is set there</small><time>Open</time></button>`).join('')}${S.sent.trade ? `<button type="button" class="job done" data-act="go" data-id="trade"><b>${short(byId[F.trade.league])}</b><span>Offer to ${F.trade.partner.manager} copied</span><small>Nothing is sent until you send it</small><time>Open</time></button>` : ''}</div></section>` : ''; }
  function record() {
    const r = F.records, hit = +(/(\d+) beat/.exec(r.note) || [0, 0])[1];
    return `<section class="rec"><h2>How our calls have done</h2><div class="tally" role="img" aria-label="${hit} of ${r.followed} followed calls beat the alternative">${Array.from({ length: r.followed }, (_, i) => `<i class="${i < hit ? 'hit' : ''}"></i>`).join('')}</div><p class="fine">You followed ${r.followed} of ${r.decided} calls. ${hit} beat the alternative (filled). That is not yet enough to tell skill from luck.</p></section>`;
  }

  // ---------- team ----------
  function team() {
    const l = byId[S.league], dyn = l.type === 'dynasty'; if (!dyn && S.lens === 'value') S.lens = 'game';
    const d = M.depth(l, S.lens), rk = [...d.cols].sort((a, b) => a.rank - b.rank), top = rk[0], low = rk[rk.length - 1];
    const num = (r) => (S.lens === 'value' ? k(r.value) : S.lens === 'age' ? n1(P[r.id].age || 0) : n1(P[r.id].ppg));
    const mag = (r, cls) => magnet({ id: r.id, k: r.id, name: last(r.id), sub: `${first(r.id)}<span class="only-wide">, ${P[r.id].team}${P[r.id].age && S.lens !== 'age' ? `, ${n1(P[r.id].age)}` : ''}</span>`, val: val(r) || num(r), st: statusOf(r), cls, say: `${say(r.id, S.lens === 'value' ? `market value ${k(r.value)}` : S.lens === 'age' ? `age ${n1(P[r.id].age || 0)}` : `${n1(P[r.id].ppg)} points a game`)}${statusOf(r) ? `, ${r.status.toLowerCase()}` : ''}` });
    const col = (c) => {
      const cutAt = S.lens === 'age' ? c.active.filter((r) => (P[r.id].age || 0) < M.AGE_LINE[c.pos]).length : S.lens === 'game' ? c.start : -1;
      const items = c.active.map((r, i) => (i === cutAt ? `<div class="cut"></div>${mag(r, 'bench')}` : mag(r, cutAt >= 0 && i > cutAt ? 'bench' : ''))).join('');
      return `<div class="col" style="--hang:${((c.rank - 1) / (l.of - 1)).toFixed(3)}"><i class="wire"></i><h3 class="head"${c === low ? ' data-loop data-pad="4"' : ''}><b>${c.pos}</b><span>${ord(c.rank)}</span></h3><div class="stack">${items}${cutAt === c.active.length && cutAt >= 0 ? '<div class="cut"></div>' : ''}${c.taxi.length ? `<p class="sub">Taxi squad</p>${c.taxi.map((r) => mag(r, 'taxi')).join('')}` : ''}${c.pos === 'TE' ? d.extra.map((x) => `<p class="sub">${x.pos === 'K' ? 'Kicker' : 'Defense'}</p>${x.active.map((r) => mag(r, '')).join('')}`).join('') : ''}</div></div>`;
    };
    const lineSay = { game: 'Tape: starters above, bench below.', age: `Tape: the age where value usually starts to fall (${POS.map((p) => `${p} ${M.AGE_LINE[p]}`).join(', ')}). A rule of thumb.`, value: 'Market value today, highest first.' }[S.lens];
    const head = `<h1>${ord(top.rank)} at ${POS_ONE[top.pos]}, ${ord(low.rank)} at ${POS_ONE[low.pos]}</h1><p class="lede">${l.name}, ${l.record}, ${ord(l.place)} of ${l.of}. ${pct(l.playoffPct)} to make the playoffs, ${pct(l.titlePct)} to win it all.</p>
      <div class="tools">${seg('lens', S.lens, [['game', 'Points'], ...(dyn ? [['value', 'Value']] : []), ['age', 'Age']])}</div>`;
    const tep = l.format.includes('TE +');
    const main = `<p class="scale-note"><span>Top rail: best in the league</span><span>Lower: weaker</span></p><section class="stage depth" aria-label="Depth chart by position. Columns hang by league rank.">${d.cols.map(col).join('')}</section>
      <p class="fine" style="margin-top:12px">${lineSay}${S.lens === 'game' && tep ? ' Points do not include the tight end bonus.' : ''}</p>${S.moment === 'gameday' ? key('Questionable', 'Out', 'Bye') : ''}`;
    const fix = l.id === F.trade.league ? `<p>We would fix ${POS_MANY[low.pos]} first. A trade with ${F.trade.partner.manager} is ready to look at.</p><button type="button" class="link" data-act="go" data-id="trade">Open the trade board</button>` : `<p>We would work on ${POS_MANY[low.pos]} first.</p>`;
    const side = `<section><h2>Strength against the league</h2><div class="bars">${d.cols.map((c) => strength(c, l)).join('')}</div><p class="legend" style="margin-top:12px"><span><i class="k-dot"></i>You</span><span><i class="k-tick"></i>League middle</span><span>Right end: league best</span></p><div class="fix">${fix}</div></section>
      ${dyn ? picks(l) : '<section><h2>Picks</h2><p class="lede">This league redrafts every year, so there are no picks to hold.</p></section>'}
      ${dyn ? (l.id === F.outlook.league ? `<section><h2>Where each plan leads</h2>${outlook(S.plan, true)}</section>` : `<section><h2>Where each plan leads</h2><p class="lede">The sample only has a three-year outlook for ${short(byId[F.outlook.league])}.</p><button type="button" class="link" data-act="open-team" data-id="${F.outlook.league}">Open ${short(byId[F.outlook.league])}</button></section>`) : ''}`;
    return page('team', head, main, side, '');
  }
  function strength(c, l) {
    const lo = c.leagueBest * 0.6, x = (v) => Math.max(0, Math.min(100, ((v - lo) / (c.leagueBest - lo)) * 100)), gap = M.r1(c.points - c.leagueMedian);
    const t = c.rank === 1 ? 'best in the league' : Math.abs(gap) < 0.05 ? `right at the middle, ${n1(c.leagueBest - c.points)} behind the best` : `${n1(Math.abs(gap))} ${gap > 0 ? 'above' : 'under'} the middle, ${n1(c.leagueBest - c.points)} behind the best`;
    return `<div class="bar"><b>${c.pos}</b><div class="track"><i class="mid" style="left:${x(c.leagueMedian)}%"></i><i class="top-end" style="right:0"></i><i class="you" style="left:${x(c.points)}%"></i></div><p><b>${n1(c.points)} points a game</b>, ${t}</p></div>`;
  }
  function picks(l) {
    const years = [...new Set(l.picks.map((p) => p.season))], n1st = l.picks.filter((p) => p.round === 1).length;
    return `<section><h2>Picks</h2><p class="lede">${word(l.picks.length)} through round 3, ${word(n1st, true)} of them firsts.</p><div class="pickboard"><b></b>${years.map((y) => `<b>${y}</b>`).join('')}${[1, 2, 3].map((r) => `<span>${ord(r)}</span>${years.map((y) => { const ps = l.picks.filter((p) => p.season === y && p.round === r).sort((a, b) => (a.from === 'own' ? -1 : 1)); return `<div>${ps.length ? ps.map((p) => `<div class="pk">${p.from === 'own' ? 'Your own' : p.from}</div>`).join('') : '<div class="pk none">Traded</div>'}</div>`; }).join('')}`).join('')}</div></section>`;
  }
  function outlook(plan, pick) {
    const o = F.outlook, max = 12, p = o.plans.find((x) => x.name === plan);
    return `${pick ? `<div class="tools" style="margin-bottom:12px">${seg('plan', plan, o.plans.map((x) => [x.name, x.name]))}</div>` : ''}<p class="fine">Title chance each year under “${plan}”, with the range we can defend. Thin bars: the other plans.</p>
      <div class="fan" role="img" aria-label="${o.years.map((y, i) => `${y}: ${p.title[i]} percent, between ${p.low[i]} and ${p.high[i]}`).join('. ')}">${o.years.map((y, i) => `<div class="fan-row"><b>${y}</b><div class="fan-x">${o.plans.map((q) => `<i class="${q === p ? 'on' : ''}" style="left:${(q.low[i] / max) * 100}%;width:${((q.high[i] - q.low[i]) / max) * 100}%"></i>`).join('')}<u style="left:${(p.title[i] / max) * 100}%"></u></div><span>${p.title[i]}%<small>${p.low[i]} to ${p.high[i]}</small></span></div>`).join('')}<div class="fan-row ax"><b></b><div class="fan-x"><em style="left:0">0%</em><em style="left:${(5 / max) * 100}%">5%</em><em style="left:${(10 / max) * 100}%">10%</em></div><span></span></div></div><p class="fine">${o.note} Treat them as direction, not odds.</p>`;
  }

  // ---------- trade ----------
  const offer = () => { const t = F.trade; return `${P[t.give[0].id].name}${S.trade.pick ? ' and my 2028 2nd' : ''} for ${P[t.get[0].id].name}`; };
  const message = () => `Hey ${F.trade.partner.manager}, would you do ${offer()}? You are chasing a title with thin running backs, and I am short at receiver.`;
  function trade() {
    const t = F.trade, l = byId[t.league], g = t.give[0].id, r = t.get[0].id, d = M.deal(S.trade.pick), aft = S.trade.after, w = t.partner;
    const mine = (id) => magnet({ id, k: `t:${id}`, name: last(id), sub: first(id), val: k(P[id].sf), cls: 'ours', say: `${say(id, `market value ${k(P[id].sf)}`)}, ${aft && id === g ? `now with ${w.manager}` : 'yours'}`, attr: !aft && id === g ? 'data-to="#land-rb" data-at="0.5"' : '' });
    const theirs = magnet({ id: r, k: `t:${r}`, name: last(r), sub: first(r), val: k(P[r].sf), say: `${say(r, `market value ${k(P[r].sf)}`)}, ${aft ? 'now yours' : `with ${w.manager}`}`, attr: aft ? '' : 'data-to="#land-wr" data-at="0.5"' });
    const stack = (pos) => l.roster.filter((x) => P[x.id].pos === pos && !x.taxi && !(aft && x.id === g)).sort((a, b) => b.value - a.value).slice(0, pos === 'WR' && aft ? 3 : 4).map((x) => mine(x.id)).join('');
    const ps = l.picks.filter((p) => p.season === 2028).map((p, i) => ({ ...p, k: `pk:${p.round}:${p.from}`, on: p.round === 2 && p.from === 'own' })).filter((p) => !(aft && p.on && S.trade.pick)).sort((a, b) => (S.trade.pick ? (b.on ? 1 : 0) - (a.on ? 1 : 0) : 0));
    const pk = (p) => magnet({ k: p.k, id: 'pick', act: p.on ? 'toggle-pick' : 'noop', name: `2028 ${ord(p.round)}`, sub: p.on ? k(M.PICK.value) : p.from === 'own' ? 'your own' : p.from, cls: 'ours', attr: !aft && p.on && S.trade.pick ? 'data-to="#land-pk" data-at="0.5"' : '', say: `Your 2028 ${ord(p.round)}${p.from === 'own' ? '' : ` from ${p.from}`}${p.on ? `, ${S.trade.pick ? 'in the offer, tap to take it out' : 'not in the offer, tap to add it'}` : ''}` });
    const pick2 = pk({ round: 2, from: 'own', on: true, k: 'pk:2:own' });
    const place = l.standings.findIndex((s) => s.name === w.team) + 1, rbRank = +(/rank (\d+) of/.exec(w.stance) || [0, 0])[1], out = P[g].sf + (S.trade.pick ? M.PICK.value : 0);
    const ghost = (id) => `<div class="strip ghost" style="--e:${em(last(id))}"><span class="n">${last(id)}</span><span class="d"><span>was here</span></span></div>`;
    const head = `<h1>${last(g)} for ${last(r)}</h1><p class="lede">${l.name}, with ${w.manager}. ${S.moment === 'gameday' ? F.actions.gameday.find((a) => a.id === 'trade').due : 'Best done before the rookie draft'}.</p>`;
    const main = `<section class="stage table" aria-label="Both teams' boards, ${aft ? 'after' : 'before'} the trade">
      <div class="side them"><div class="who"><b>${w.manager}</b>${w.team}<span>${w.record}, ${ord(place)}</span></div>
        <div class="col"><h3 class="head"><b>RB</b><span>${ord(rbRank)}</span></h3><div class="stack" id="land-rb">${aft ? mine(g) : '<div class="slot-open">Thin here</div>'}</div></div>
        <div class="col"><h3 class="head"><b>WR</b></h3><div class="stack">${aft ? ghost(r) : theirs}</div></div>
        <div class="col"><h3 class="head"><b>Picks</b></h3><div class="stack" id="land-pk">${S.trade.pick ? (aft ? pick2 : '<div class="slot-open">Your 2nd</div>') : '<div class="slot-open">Nothing</div>'}</div></div></div>
      <div class="across">${aft ? 'After' : 'The offer'}</div>
      <div class="side you"><div class="who"><b>You</b>Night Shift<span>${l.record}, ${ord(l.place)}</span><dl><dt>Value out</dt><dd>${k(out)}</dd><dt>Value in</dt><dd>${k(P[r].sf)}</dd></dl></div>
        <div class="col"><h3 class="head"><b>RB</b><span>${ord(l.depth.RB.rank)}</span></h3><div class="stack">${stack('RB')}</div></div>
        <div class="col"><h3 class="head"><b>WR</b><span>${ord(l.depth.WR.rank)}</span></h3><div class="stack">${aft ? theirs : ''}<div class="stack" ${aft ? '' : 'id="land-wr"'}>${stack('WR')}</div></div></div>
        <div class="col"><h3 class="head"><b>Picks</b></h3><div class="stack">${ps.map(pk).join('')}</div></div></div></section>
      <p class="fine" style="margin-top:12px">Ranks are before the trade. Numbers on the magnets are market value today. The rest of ${poss(w.manager)} roster is not in the sample.</p><section id="four">${fourBoard(d)}</section>`;
    const side = `<section><h2>How much does this season matter?</h2><div id="verdict">${verdictBox(d)}</div>
        <div class="dial"><div class="zones" id="zones" style="grid-template-columns:${zoneCols(d)}">${zones(d)}</div><input type="range" id="weight" min="0" max="100" step="5" value="${Math.round(S.trade.w * 100)}" style="--at:${S.trade.w * 100}%" aria-label="Weight on this season" aria-valuetext="${weightSay()}"><i class="her" id="her" style="left:calc(17px + (100% - 34px) * ${M.theirBreakEven(d).toFixed(3)})"></i></div>
        <div class="ends"><span>Build for later</span><span>Win this year</span></div><p class="fine" id="her-say" style="margin-top:8px">${herSay(d)}</p></section>
      <section><h2>How far to go</h2><div class="stops">
        <button type="button" class="stop" data-act="stop" data-v="open" aria-pressed="${!S.trade.pick}"><b>Open</b><span>${t.range.open}</span></button>
        <button type="button" class="stop" data-act="stop" data-v="target" aria-pressed="${S.trade.pick}"><b>Target</b><span>${t.range.target}</span></button>
        <div class="stop end"><b>Walk away</b><span>${t.range.walkAway}. The sample has no price for a 1st, so we stop short of it.</span></div></div></section>
      <section><h2>Why it could work</h2><ul class="why">${t.why.map((x) => `<li>${x}</li>`).join('')}</ul><p class="fine" style="margin-top:12px"><b>Not known.</b> ${t.unknown[0]} ${t.confidence} confidence.</p></section>
      <section><h2>What gets copied</h2><p class="note" id="msg">${message()}</p></section>`;
    const dock = `<div class="row">${seg('table', aft ? 'after' : 'now', [['now', 'Now'], ['after', 'After']])}<button type="button" class="btn" data-act="copy-offer">Copy offer and open Sleeper</button></div>`;
    return page('trade', head, main, side, dock);
  }
  const Q = [['market', 'Market value today', 3000, 300, 0], ['points', 'Points a week', 3, 0.5, 1], ['title', 'Title chance, % points', 3, 0.7, 1], ['future', 'Value in two years', 3000, 500, 0]];
  function fourBoard(d) {
    const him = F.trade.partner.manager;
    return `<h2>Four separate things</h2><p class="legend"><span><i class="y"></i>You</span><span><i class="t"></i>${him}</span><span>Above the tape: gains</span></p><div class="four">${Q.map(([q, t, max, small, dp]) => { const a = d.you[q], b = d.them[q], v = (x) => Math.max(-1, Math.min(1, x / max)).toFixed(3), sa = Math.abs(a) < small, sb = Math.abs(b) < small; const txt = sa && sb ? 'Close to even' : a >= 0 && b >= 0 ? (b > a ? `${him} gains more` : 'You gain more') : a > 0 ? `You gain, ${him} pays` : `${him} gains, you pay`; return `<div class="q"><div class="plot" role="img" aria-label="${t}: you ${signed(a, dp)}, ${him} ${signed(b, dp)}"><i class="stem you" style="--v:${v(a)}"></i><i class="stem them" style="--v:${v(b)}"></i><span class="tag you" style="--v:${v(a)}">${signed(a, dp)}</span><span class="tag them" style="--v:${v(b)}">${signed(b, dp)}</span></div><h3>${t}</h3><p>${txt}</p></div>`; }).join('')}</div><p class="fine" style="margin-top:8px">Each column has its own scale (3,000 in value, or 3 points, to the edge). They are never added together.</p>`;
  }
  const weightSay = () => { const w = S.trade.w; return `${Math.round(w * 100)} percent on this season, ${Math.round((1 - w) * 100)} on later. ${M.verdict(M.deal(S.trade.pick), w).say}`; };
  function verdictBox(d) { const v = M.verdict(d, S.trade.w), p = Math.round(S.trade.w * 100); return `<div class="verdict"><b>${v.say}</b></div><p class="lede">With ${p}% on this season, it adds ${n1(v.now)} now and ${n1(v.future)} later: ${n1(v.score)} for you. We ask from 1 and send from 2.</p>`; }
  const zoneCols = (d) => { const c = [0, M.cut(d, 2), M.cut(d, 1), M.cut(d, 0.5), 1]; return c.slice(1).map((x, i) => `${Math.max(0, x - c[i]).toFixed(3)}fr`).join(' '); };
  const zones = (d) => { const now = M.verdict(d, S.trade.w).tone; return ['Send it', 'Ask', 'Close', ''].map((n, i) => `<span${3 - i === now ? ' data-on' : ''}>${n}</span>`).join(''); };
  function herSay(d) { const b = M.theirBreakEven(d), t = F.trade.partner; return `Dashed line: the same sum for ${t.manager}. It only pays off there if this season is at least ${Math.round(b * 20) * 5}% of what matters. At ${t.record}, it probably is.`; }

  // ---------- draft ----------
  const taken = () => new Set(S.d.made);
  const advice = () => M.advise(S.d.made.length, taken(), S.d.got);
  function proMagnet(p, a, o = {}) {
    const x = a.by[p.id], c = !x ? null : a.up ? (a.next ? x.next : null) : x.here, sel = o.sel === p.id && a.up && a.list[0].p !== p;
    return magnet({ k: `w:${p.id}`, id: o.id || p.id, act: o.act || 'sel', name: last2(p), sub: first2(p), val: c === null || c > 0.95 ? '' : chance(c), cls: 'pro', attr: `aria-pressed="${sel}"`, extra: `;--p:${c === null ? 0 : c.toFixed(2)}`, say: `${p.name}, ${POS_ONE[p.pos]}, tier ${p.tier}${c === null ? '' : `, ${chanceSay(c)} to be there at your ${a.up ? 'next pick' : 'pick'}`}` });
  }
  const first2 = (p) => p.name.split(' ')[0], last2 = (p) => p.name.slice(p.name.indexOf(' ') + 1);
  const label = (i) => D.order[i].label;
  const boss = Object.fromEntries(byId[D.league].standings.map((s) => [s.name, s.manager]));
  function draft() {
    const i = S.d.made.length, over = i >= D.order.length, a = advice(), t = taken(), sel = S.d.sel && !t.has(S.d.sel) ? S.d.sel : a.list.length ? a.list[0].p.id : null, r = M.runs(S.d.made), max = Math.max(1, ...POS.map((p) => (a.wait[p] ? a.wait[p].now - a.wait[p].later : 0)));
    const o = D.order[i], at = M.nextMine(i), away = at === undefined ? 0 : at - i;
    const status = over ? `<div class="say"><b>Draft complete</b><span>All 48 picks are in</span></div>` : `<span class="pickno">${o.label}</span><div class="say"><b>${o.team === ME ? 'You are on the clock' : `${boss[o.team]} is picking`}</b><span>${o.team === ME ? (o.via && o.via !== 'own' ? `Pick from ${o.via}` : 'Your own pick') : at === undefined ? 'You have no picks left' : away === 1 ? `You are next, at ${label(at)}` : `You pick in ${away}, at ${label(at)}`}</span></div>${o.team === ME ? `<span class="time" id="clock">${mmss(S.d.left)}</span>` : ''}`;
    const rail = D.order.map((x, j) => { const id = S.d.made[j], p = id && pros[id], t2 = p ? last2(p) : boss[x.team]; return `<div class="chip${p ? ' in' : ''}${j === i ? ' now' : ''}${x.team === ME ? ' me' : ''}" data-chip="${j}" style="--e:${em(t2)}"><b>${t2}</b>${x.label}${p ? `, ${p.pos}` : ''}</div>`; }).join('');
    const heads = POS.map((pos) => { const w = a.wait[pos], lost = w ? w.now - w.later : 0, run = r[pos] >= 3; return `<div><h3 class="head"><b>${pos}</b><span>${run ? `Run: ${r[pos]} of 6` : D.needs[pos]}</span></h3><div class="cost" style="--w:${(lost / max).toFixed(3)}"><i></i></div></div>`; }).join('');
    const tiers = [...new Set(D.prospects.map((p) => p.tier))].map((n) => {
      const all = D.prospects.filter((p) => p.tier === n), left = all.filter((p) => !t.has(p.id));
      if (!left.length) return `<section class="tier gone"><h3><b>Tier ${n}</b> all gone</h3></section>`;
      const cell = (p) => { const j = S.d.made.indexOf(p.id); if (j < 0) return `<div${a.list.length && p === a.list[0].p ? ' data-loop data-pad="6"' : ''}>${proMagnet(p, a, { sel })}</div>`; const me = D.order[j].team === ME; return `<div class="strip ${me ? 'ours' : 'ghost'} pro" style="--e:${em(last2(p))}"><span class="n">${last2(p)}</span><span class="d"><span>${me ? 'Yours' : label(j)}</span>${me ? `<span class="v">${label(j)}</span>` : ''}</span></div>`; };
      return `<section class="tier"><h3><b>Tier ${n}</b> ${left.length} of ${all.length} left</h3><div class="grid">${POS.map((pos) => `<div class="col ${pos.toLowerCase()}"><div class="stack">${all.filter((p) => p.pos === pos).map(cell).join('')}</div></div>`).join('')}</div></section>`;
    }).join('');
    const pickNo = a.pick ? label(a.pick - 1) : '', nextNo = a.next ? label(a.next - 1) : '';
    const main = `<div class="live"><div class="on-clock">${status}<button type="button" class="btn quiet" data-act="${over ? 'draft-reset' : 'draft-pause'}">${over ? 'Start over' : S.d.run ? 'Pause' : 'Resume'}</button></div>
        <div class="rail" id="rail" aria-label="Pick order" tabindex="0">${rail}</div><div class="colheads">${heads}</div></div>
      <p class="fine wall-key">${over ? 'Every magnet found a home.' : a.done ? 'You have no picks left.' : `${a.up ? (a.next ? `%: chance he lasts to ${nextNo}.` : 'Your last pick.') : `%: chance he is there at ${pickNo}.`}${a.next ? ' Bar by position: cost of waiting.' : ''}`}</p>
      <div class="stage wall-board">${tiers}</div>`;
    const side = `${a.next ? `<section class="only-wide"><h2>What waiting costs</h2><div class="cost-table">${POS.filter((p) => a.wait[p]).map((p) => costRow(p, a.wait[p], nextNo)).join('')}</div></section>` : ''}
      <section><h2>Your picks</h2><div class="mine">${M.mine.map((j) => { const id = S.d.made[j], p = id && pros[id]; return `<div class="col">${p ? `<div class="strip ours" style="--e:${em(last2(p))}"><span class="n">${last2(p)}</span><span class="d"><span>${p.pos}, tier ${p.tier}</span><span class="v">${label(j)}</span></span></div>` : `<div class="slot-open">${label(j)}</div>`}</div>`; }).join('')}</div></section>
      <section><h2>How the pick is chosen</h2><p class="lede">Value now, plus what should still be there at your next pick. We lean 15% toward a thin position and 20% toward a weak one. Chances come from average draft position and its spread, so a room that drafts oddly will beat them.</p></section>`;
    return page('draft', '', main, side, draftDock(a, sel));
  }
  const costRow = (p, w, at) => `<div class="bar"><b>${p}</b><div class="track dumb"><i class="lost" style="left:${(w.later / 7200) * 100}%;width:${((w.now - w.later) / 7200) * 100}%"></i><i class="then" style="left:${(w.later / 7200) * 100}%"></i><i class="you" style="left:${(w.now / 7200) * 100}%"></i></div><p><b>${k(w.now)} now</b>, about ${k(Math.round(w.later / 100) * 100)} at ${at}</p></div>`;
  function draftDock(a, sel) {
    if (a.done) return S.d.made.length >= D.order.length ? `<div><h2>${word(S.d.got.length)} players added</h2><p>${list(S.d.got.map((id) => last2(pros[id])))}.</p></div>` : '<p>You have no picks left. The rest of the draft plays out.</p>';
    if (S.d.wait) return `<div><h2>Waiting for Sleeper</h2><p>“${pros[S.d.wait].name}” is copied. Make the pick there and this board fills in.</p></div>`;
    if (!a.up) return `<div class="row between"><h2>Plan for ${label(a.pick - 1)}</h2><button type="button" class="link" data-act="draft-skip">Skip to my pick</button></div><div class="trio">${a.list.slice(0, 3).map((x) => `<div class="col">${proMagnet(x.p, a, { act: 'find' }).replace('data-k="w:', 'data-k="plan:')}</div>`).join('')}</div>`;
    const x = a.by[sel], p = x.p, top = a.list[0], close = a.list[1] && a.list[1].score > top.score * 0.985 ? a.list[1].p : null, same = D.prospects.filter((q) => q.tier === p.tier && q.pos === p.pos && !taken().has(q.id)), need = D.needs[p.pos], late = a.next ? `${chanceSay(x.next).replace(/^\w/, (c) => c.toUpperCase())} to last until ${label(a.next - 1)}. ` : '';
    const why = top.p === p ? `${same.length === 1 ? `Last tier ${p.tier} ${POS_ONE[p.pos]}` : `One of ${word(same.length, true)} tier ${p.tier} ${POS_MANY[p.pos]} left`}${need !== 'Set' ? `, and you are ${need.toLowerCase()} there` : ''}. ` : `We would take ${top.p.name} first. `;
    return `<div><h2>Take ${p.name}</h2><p>${why}${late}About ${p.starter} in 100 like him become starters.${close && top.p === p ? ` Close call with ${close.name}.` : ''}</p></div><div class="row"><button type="button" class="btn" data-act="draft-take" data-id="${p.id}">Copy name and open Sleeper</button>${top.p !== p ? '<button type="button" class="btn quiet" data-act="sel" data-id="">Back</button>' : ''}</div>`;
  }
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  let timer = 0;
  function runDraft(delay = 2600) {
    clearTimeout(timer); if (S.screen !== 'draft' || !S.d.run || S.d.wait || S.d.made.length >= D.order.length) return;
    if (D.order[S.d.made.length].team !== ME) { timer = setTimeout(() => pickIn(M.scripted(S.d.made.length, taken())), delay); return; }
    timer = setTimeout(() => { S.d.left--; const c = $('#clock'); if (c) c.textContent = mmss(S.d.left); if (S.d.left <= 0) { const id = M.scripted(S.d.made.length, taken()); pickIn(id, `Time ran out. Sleeper picked ${pros[id].name} for you.`); } else runDraft(); }, 1000);
  }
  // One pick arrives: the magnet leaves the wall and lands in the pick line.
  function pickIn(id, note) {
    const i = S.d.made.length, o = D.order[i], p = pros[id], el = $(`.wall-board [data-k="w:${id}"]`, board), from = el && el.getBoundingClientRect(), copy = el && el.cloneNode(true), me = o.team === ME;
    S.d.made.push(id); if (me) S.d.got.push(id); S.d.sel = null; S.d.wait = false; S.d.left = D.clockSeconds;
    const nx = D.order[i + 1], msg = note || `${o.label}: ${me ? 'you' : o.team} took ${p.name}, ${POS_ONE[p.pos]}.${nx && nx.team === ME ? ' You are on the clock.' : ''}`;
    redraw(); live.textContent = msg; if (note) tell(note);
    if (copy) { if (me) copy.classList.add('ours'); fly(copy, from, $(`[data-chip="${i}"]`, board)); }
    runDraft(nx && nx.team === ME ? 1000 : 2600);
  }

  // ---------- player ----------
  function player() {
    const id = S.player, p = P[id], intel = F.intel.find((x) => x.id === id), ex = M.exposure(id, S.lineups), own = ex.filter((x) => x.r), any = own[0] && own[0].r, u = intel && M.usage(intel);
    const range = intel ? intel.range : any && any.proj ? { floor: any.floor, mid: any.proj, ceil: any.ceil } : null, st = own.map((x) => x.r.status).find(Boolean) || '';
    const line = u ? u.say : own.length ? `${own.length > 1 ? `On ${word(own.length, true)} of your five teams` : `On your ${short(own[0].l)} team`}.` : id === F.trade.get[0].id ? `The receiver we would ask ${F.trade.partner.manager} for.` : 'Not on any of your teams.';
    const head = `<div class="plate-wrap"><div class="plate" data-k="plate" style="--e:${em(last(id))}"><p>${p.pos === 'DEF' ? 'Defense' : p.name.split(' ')[0]}</p><h1>${last(id)}</h1><div class="plate-row"><p>${POS_ONE[p.pos].replace(/^\w/, (c) => c.toUpperCase())}, ${p.team}${p.age ? `, age ${n1(p.age)}` : ''}, bye week ${p.bye}</p>${st && S.moment === 'gameday' ? `<p>${dot(st)} ${st}</p>` : ''}</div></div><p class="lede big">${line}</p></div>`;
    const X = (v) => (v / 36) * 100;
    const main = `${range ? `<section><h2>This week</h2><div class="band" role="img" aria-label="Projected ${range.mid}, usually between ${range.floor} and ${range.ceil}"><i class="ax"></i><i class="span" style="left:${X(range.floor)}%;width:${X(range.ceil - range.floor)}%"></i><i class="mid" style="left:${X(range.mid)}%"></i><b style="left:${X(range.floor)}%">${Math.round(range.floor)}</b><b style="left:${X(range.mid)}%">${Math.round(range.mid)}</b><b style="left:${X(range.ceil)}%">${Math.round(range.ceil)}</b>${[0, 10, 20, 30].map((t) => `<span class="t" style="left:${X(t)}%">${t}</span>`).join('')}</div><p class="fine">About two weeks in three land between ${Math.round(range.floor)} and ${Math.round(range.ceil)} points.</p></section>` : `<section><h2>This week</h2><p class="lede">${st === 'Bye' ? 'On bye. No game, no points.' : st === 'Out' ? 'Ruled out. No projection.' : 'No weekly projection in the sample.'}</p></section>`}
      ${intel ? `<section class="stage"><h2>Points against usage</h2><p class="readout" id="read-use" aria-live="polite"></p><div class="chart" data-chart="usage" tabindex="0" role="group" aria-label="Ten weeks of points and usage. Use the left and right arrow keys to read each week."></div><p class="legend"><span><i class="k-dot ink"></i>Points he scored</span><span><i class="k-tick wide"></i>What his usage is worth</span></p>
        <details><summary>Show the numbers</summary><table><thead><tr><th>Week</th><th>Points</th><th>Usage worth</th><th>Snaps</th></tr></thead><tbody>${intel.games.map((g) => `<tr><td>${g.week}</td><td>${n1(g.points)}</td><td>${n1(g.expected)}</td><td>${g.snaps}%</td></tr>`).join('')}</tbody></table></details></section>` : `<section><h2>Points against usage</h2><p class="lede">The sample has week-by-week usage for ${list(F.intel.map((x) => last(x.id)))} only.</p></section>`}`;
    const NAME = { starts: 'Starts', bench: 'Bench', taxi: 'Taxi', faces: 'Against' };
    const expo = `<section><h2>On your boards</h2><div class="five nogut expo">${ex.map((x) => `<div><b>${short(x.l)}</b>${x.role ? `<span class="role ${x.role}">${NAME[x.role]}</span>` : '<span class="role none">No</span>'}</div>`).join('')}</div><p class="fine" style="margin-top:8px">${own.length > 1 ? `One injury would hit ${list(own.map((x) => short(x.l)))} at once.` : own.length ? 'You hold him in one league, so the risk stays there.' : 'You do not hold him anywhere.'}</p></section>`;
    const value = intel ? `<section><h2>Market value</h2><p class="readout" id="read-val" aria-live="polite"></p><div class="chart" data-chart="value" tabindex="0" role="group" aria-label="Market value over 24 months. Use the left and right arrow keys to read each month."></div>
        <p class="lede">You rank him ${ord(intel.yours)}, the market ${ord(intel.market)}. ${intel.yours < intel.market ? 'You like him more than most, so offers for him will usually look low to you.' : 'Others like him more than you do, so this is a good time to listen to offers.'}</p><p class="fine">${intel.ageCurve}. He is ${n1(p.age)}.</p>
        <details><summary>Show the numbers</summary><table><thead><tr><th>Months ago</th><th>Value</th></tr></thead><tbody>${intel.valueHistory.map((v, i) => `<tr><td>${23 - i}</td><td>${k(v)}</td></tr>`).reverse().join('')}</tbody></table></details></section>` : `<section><h2>Market value</h2><p class="lede">${p.sf ? `${k(p.sf)} in Superflex, ${k(p.oneQb)} with one quarterback.` : 'Not priced.'} No history in the sample.</p></section>`;
    const mind = intel ? `<section><h2>What would change our mind</h2><ul class="mind">${intel.changeMind.map((m) => `<li><b>${m}</b><span>${mindSay(m, intel)}</span></li>`).join('')}</ul><p class="fine"><b>Not known.</b> ${intel.unknown}.</p></section>` : '';
    const back = { team: 'the depth chart', lineup: 'the lineup', trade: 'the trade', home: 'Home', next: 'Next', draft: 'the draft' }[S.from];
    return page('player', head, main + value, expo + mind, `<div class="row even"><button type="button" class="btn quiet" data-act="find-player">Find a player</button>${back && S.from !== 'player' ? `<button type="button" class="btn quiet" data-act="go" data-id="${S.from}">Back to ${back}</button>` : ''}</div>`);
  }
  function mindSay(m, it) {
    const sn = /Snap share under (\d+)%/.exec(m); if (sn) { const a = it.games.slice(-2).map((g) => g.snaps); return `Last two weeks: ${a[0]}% and ${a[1]}%. ${Math.min(...a) - sn[1] > 10 ? 'Not close.' : 'Getting close.'}`; }
    if (/market moving past/.test(m)) return `The market has him ${it.market - it.yours} places behind your rank.`;
    return 'The sample does not track this.';
  }
  function charts() {
    const it = F.intel.find((x) => x.id === S.player); if (!it) return;
    const c1 = $('[data-chart="usage"]', board), c2 = $('[data-chart="value"]', board);
    if (c1) {
      const W = c1.clientWidth, H = desk.matches ? 210 : 176, l = 24, r = 4, top = 8, b = 22, max = Math.max(...it.games.flatMap((g) => [g.points, g.expected])) > 25 ? 30 : 20, bw = (W - l - r) / 10, x = (i) => l + bw * (i + 0.5), y = (v) => top + (1 - v / max) * (H - top - b), on = S.week;
      c1.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" aria-hidden="true">${[0, 10, 20, 30].filter((v) => v <= max).map((v) => `<line x1="${l}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--hair)"/><text x="${l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}<rect x="${l + bw * on}" y="${top - 6}" width="${Math.max(1, bw)}" height="${H - top - b + 10}" fill="var(--ink)" opacity=".08"/>${it.games.map((g, i) => `<line x1="${x(i)}" x2="${x(i)}" y1="${y(g.expected)}" y2="${y(g.points)}" stroke="var(--ink-2)" stroke-width="2"/><rect x="${x(i) - 9}" y="${y(g.expected) - 1.5}" width="18" height="3" fill="var(--ink)"/><circle cx="${x(i)}" cy="${y(g.points)}" r="6" fill="var(--ours)" stroke="var(--board)" stroke-width="2"/><text x="${x(i)}" y="${H - 5}" text-anchor="middle">${g.week}</text>`).join('')}</svg><i class="last4" data-loop data-pad="1" style="position:absolute;left:${l + bw * 6 + 2}px;width:${bw * 4 - 4}px;top:${y(Math.max(...it.games.slice(-4).map((g) => Math.max(g.points, g.expected)))) - 9}px;bottom:${H - y(Math.min(...it.games.slice(-4).map((g) => Math.min(g.points, g.expected)))) - 9}px"></i>`;
      const g = it.games[on]; $('#read-use').innerHTML = `<span>Week ${g.week}: <b>${n1(g.points)}</b> on usage worth <b>${n1(g.expected)}</b>, ${g.snaps}% of snaps</span>`;
    }
    if (c2) {
      const v = it.valueHistory, W = c2.clientWidth, H = desk.matches ? 180 : 156, l = 46, r = 8, top = 10, b = 22, lo = Math.floor(Math.min(...v) / 1000) * 1000, hi = Math.ceil(Math.max(...v) / 1000) * 1000, x = (i) => l + ((W - l - r) * i) / 23, y = (q) => top + (1 - (q - lo) / (hi - lo)) * (H - top - b), on = S.month, step = hi - lo > 2000 ? 1000 : 1000;
      const ticks = []; for (let q = lo; q <= hi; q += step) ticks.push(q);
      c2.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" aria-hidden="true">${ticks.map((q) => `<line x1="${l}" x2="${W}" y1="${y(q)}" y2="${y(q)}" stroke="var(--hair)"/><text x="${l - 6}" y="${y(q) + 4}" text-anchor="end">${k(q)}</text>`).join('')}<line x1="${x(on)}" x2="${x(on)}" y1="${top}" y2="${H - b}" stroke="var(--ink-2)"/><polyline points="${v.map((q, i) => `${x(i).toFixed(1)},${y(q).toFixed(1)}`).join(' ')}" fill="none" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(on)}" cy="${y(v[on])}" r="5.5" fill="var(--ours)" stroke="var(--board)" stroke-width="2"/><text x="${l}" y="${H - 4}">2 years ago</text><text x="${W - r}" y="${H - 4}" text-anchor="end">Now</text></svg>`;
      const ago = 23 - on, d = Math.round((v[on] / v[0] - 1) * 100); $('#read-val').innerHTML = `<span>${ago ? `${ago} ${ago > 1 ? 'months' : 'month'} ago` : 'Now'}: <b>${k(v[on])}</b></span>${on ? `<span>${d >= 0 ? 'up' : 'down'} ${Math.abs(d)}% from two years ago</span>` : ''}`;
    }
  }
  function scrub(el, clientX, step) {
    const use = el.dataset.chart === 'usage', n = use ? 10 : 24, l = use ? 24 : 46, r = use ? 4 : 8, box = el.getBoundingClientRect(), f = (clientX - box.left - l) / (box.width - l - r);
    const cur1 = use ? S.week : S.month, i = step ? cur1 + step : use ? Math.floor(f * n) : Math.round(f * (n - 1)), v = Math.max(0, Math.min(n - 1, i)); if (v === cur1) return;
    if (use) S.week = v; else S.month = v; charts(); if (use) pencil([el.closest('.stage')], { draw: false });
  }
  function finder(q = '') {
    const ids = [...new Set([...F.intel.map((x) => x.id), F.trade.get[0].id, ...L.flatMap((l) => l.roster.map((r) => r.id))])], s = q.trim().toLowerCase(), hit = ids.filter((id) => !s || P[id].name.toLowerCase().includes(s)).slice(0, s ? 30 : 24);
    return hit.length ? hit.map((id) => { const n = L.filter((l) => row(l, id)).length; return `<div class="col">${magnet({ id, k: `f:${id}`, name: last(id), sub: `${first(id)}, ${P[id].pos}`, val: n ? `${n} ${n > 1 ? 'teams' : 'team'}` : '', act: 'found' })}</div>`; }).join('') : `<p class="lede">No player on your boards matches “${q.replace(/[<>&]/g, '')}”.</p>`;
  }

  // ---------- lineup ----------
  const lane = (order) => windows.findIndex((w) => w.order === order);
  const shortWhen = (w) => (w.at <= NOW ? 'Thu' : w.kick.startsWith('Sun') ? hhmm(w.at) : w.kick.split(' ')[0]);
  function targets(l) { // where the lifted magnet may legally go
    const c = cur(l), id = S.lift; if (!id) return { slots: new Set(), bench: new Set() };
    if (M.locked(row(l, id))) return { slots: new Set(), bench: new Set() };
    const at = c.findIndex((s) => s.id === id), free = (x) => !x || !M.locked(row(l, x));
    if (at < 0) return { slots: new Set(c.map((s, i) => i).filter((i) => M.eligible(c[i].slot, id) && free(c[i].id))), bench: new Set() };
    return { slots: new Set(c.map((s, i) => i).filter((i) => i !== at && M.eligible(c[i].slot, id) && free(c[i].id) && (!c[i].id || M.eligible(c[at].slot, c[i].id)))), bench: new Set(l.roster.filter((r) => !r.taxi && r.proj > 0 && !M.locked(r) && !c.some((s) => s.id === r.id) && M.eligible(c[at].slot, r.id)).map((r) => r.id)) };
  }
  function lineup() {
    if (S.moment === 'offseason') return page('lineup', '<h1>No games in May</h1><p class="lede">The lineup board fills up again in week 1. The sample has a full Sunday to look at.</p>', '', '', '<div class="row"><button type="button" class="btn" data-act="to-gameday">Go to game day</button></div>');
    const l = byId[S.league], c = cur(l), b = best(l), m = mv(l), now = winNow(l), wb = winBest(l), mt = l.matchup, T1 = targets(l), have = new Set(c.map((s) => s.id));
    const goIn = new Set(m.swaps.map((s) => s.start)), goOut = new Set(m.swaps.map((s) => s.sit)), late = M.tooLate(l, c), moved = !!S.before[l.id];
    const mag = (id, i) => {
      const r = row(l, id), lk = M.locked(r), can = S.lift && (i >= 0 ? T1.slots.has(i) : T1.bench.has(id)), up = S.lift === id, dim = S.lift && !can && !up && !M.locked(row(l, S.lift));
      const cls = [i < 0 ? 'bench' : lk ? 'fixed' : '', up ? 'up' : '', can ? 'can' : '', dim ? 'dim' : ''].join(' ');
      const d = can ? (() => { const S2 = swapped(l, S.lift, i >= 0 ? { slot: i } : { bench: id }); return signed(M.r1(M.total(l, S2) - M.total(l, c)), 1); })() : '';
      const attr = `data-slot="${i}"${!S.lift && i >= 0 && goOut.has(id) ? ' data-strike' : ''}${up ? ' aria-pressed="true"' : ''}`;
      const speak = `${say(id, r.proj ? `${n1(r.proj)} projected` : r.status.toLowerCase())}${r.status === 'Questionable' ? ', questionable' : ''}${lk ? ', played Thursday, locked' : ''}${can ? `, tap to swap, ${d} points` : ''}`;
      if (i < 0 || (!S.lift && goOut.has(id))) return magnet({ id, k: id, name: last(id), sub: first(id), val: can ? d : r.proj ? n1(r.proj) : '', st: r.status, cls, act: 'lift', attr, say: speak });
      return `<button type="button" class="strip full ${cls}" data-k="${id}" data-act="lift" data-id="${id}" ${attr} style="--e:${em(last(id))}" aria-label="${speak}"><span class="n">${last(id)}</span><span class="d"><span>${dot(r.status)}${r.status ? ' ' : ''}${P[id].pos === 'DEF' ? 'Defense' : `${first(id)}, ${P[id].team}`}</span></span><span class="big">${can ? d : n1(r.proj)}</span><span class="rng">${lk ? 'Locked' : `${Math.round(r.floor)} to ${Math.round(r.ceil)}`}</span></button>`;
    };
    const pen = (id) => { const s = !S.lift && id && m.swaps.find((x) => x.sit === id); if (!s) return ''; const r = row(l, s.start); return `<div class="col pen" style="--e:${em(last(s.start))}"><b>${last(s.start)}</b><span>${n1(r.proj)}${r.status ? `, ${r.status.toLowerCase()}` : ''}</span></div>`; };
    const foe = (i) => { const s = mt.oppStarters[i]; return `<div class="foe only-wide">${s && s.id ? `<b>${last(s.id)}</b><span>${first(s.id)}${s.status ? `, ${s.status.toLowerCase()}` : ''}</span><span class="num">${n1(s.proj)}</span>` : ''}</div>`; };
    const lanes = c.map((s, i) => `<li class="lane"><b>${s.slot === 'SUPER_FLEX' ? 'Super-<br>flex' : SLOT_NAME[s.slot]}</b><div class="run${pen(s.id) ? ' two' : ''}" style="--c:${s.id ? lane(row(l, s.id).order) : 1}"><div class="col">${s.id ? mag(s.id, i) : '<div class="slot-open">Empty</div>'}</div>${pen(s.id)}</div>${foe(i)}</li>`).join('');
    const bench = l.roster.filter((r) => !have.has(r.id) && !r.taxi), up1 = bench.filter((r) => r.proj > 0), idle = bench.filter((r) => !r.proj);
    const benchCols = windows.map((w) => { const a = up1.filter((r) => r.order === w.order).sort((x, y) => y.proj - x.proj), n = S.moreBench ? 20 : 4; return `<div class="col"><h3 class="head"><b class="t">${shortWhen(w)}</b><span>${w.at <= NOW ? 'Played' : ''}</span></h3><div class="stack">${a.slice(0, n).map((r) => `<div${!S.lift && goIn.has(r.id) ? ' data-loop data-pad="5"' : ''}>${mag(r.id, -1)}</div>`).join('') || '<div class="slot-open">Nobody</div>'}</div></div>`; }).join('');
    const hidden = windows.reduce((n, w) => n + Math.max(0, up1.filter((r) => r.order === w.order).length - 4), 0);
    const head = `<h1>${pct(now)} to beat ${mt.opponent}</h1><p class="lede">${l.name}, week ${F.week}. ${m.swaps.length ? `${pct(wb)} with ${m.swaps.length > 1 ? `${word(m.swaps.length, true)} swaps` : 'one swap'}.` : moved ? 'This is the best lineup you can still set.' : 'Nothing on your bench beats this.'}</p>`;
    const main = `<section class="stage field"><div class="lanes"><div class="when"><b>Kickoff</b>${windows.map((w, i) => `<span style="--c:${i}">${shortWhen(w)}</span>`).join('')}<em class="only-wide">${mt.opponent}, ${n1(mt.oppProj)}</em></div>${windows.map((w, i) => `<i class="guide" style="--c:${i}"></i>`).join('')}<ol>${lanes}</ol></div>
      <div class="bench-top"><h2>Bench</h2><p class="fine">By kickoff, like the board above</p></div><div class="bench4">${benchCols}</div></section>
      ${hidden || S.moreBench ? `<button type="button" class="link" data-act="more-bench">${S.moreBench ? 'Show fewer' : `Show ${hidden} more`}</button>` : ''}${idle.length ? `<p class="fine" style="margin-top:8px">Not available: ${idle.map((r) => `${last(r.id)} (${r.status.toLowerCase()})`).join(', ')}.</p>` : ''}`;
    const qs = M.questionable(l, b), rk = mt.risk, lockd = M.lockedStarters(l, c);
    const side = `${qs.length ? `<section><h2>If ${qs.length > 1 ? 'someone' : last(qs[0])} sits</h2>${qs.map((q) => `<p class="lede">${sitSay(l, b, q)}</p>`).join('')}</section>` : ''}
      ${m.swaps.length || m.helpful.length ? `<section><h2>What would move</h2><ul class="mind">${m.swaps.map((s) => `<li><b>${last(s.start)} in for ${last(s.sit)}</b><span>${signed(s.points, 1)} points. ${row(l, s.start).status === 'Questionable' ? 'He is questionable.' : 'He is healthy.'}</span></li>`).join('')}${m.helpful.map((s) => `<li><b>${last(s.id)} to ${SLOT_NAME[s.to]}</b><span>Same points. He plays ${kickSay(l, s.id)}, so the spot stays open longer.</span></li>`).join('')}${late.map((x) => `<li><b>Too late: ${last(x.id)}</b><span>He would have made it ${n1(x.total)} points, but his game was Thursday.</span></li>`).join('')}</ul></section>` : late.length ? `<section><h2>Too late for ${last(late[0].id)}</h2><p class="lede">He would have made it ${n1(late[0].total)} points, but his game was Thursday.</p></section>` : ''}
      <section><h2>How sure is ${pct(now)}?</h2>${duel(l)}<p class="fine" style="margin-top:10px">Bars show where about two weeks in three land. ${rk ? `We also tried bolder swaps. The best one, ${last(rk.start)} for ${last(rk.sit)}, would ${rk.win < 0 ? 'lower' : 'raise'} your win chance${Math.abs(rk.win) < 1 ? ' slightly' : ` by about ${Math.round(Math.abs(rk.win))} points`}.` : ''}${lockd.length ? ` ${list(lockd.map(last))} played Thursday. The sample has no final score, so the projection stands in.` : ''}</p></section>
      <section class="only-narrow"><h2>${mt.opponent}</h2><p class="lede">${mt.manager}, ${mt.record}. Plain text, because their lineup is not yours to move.</p><ul class="theirs">${mt.oppStarters.map((s) => (s.id ? `<li><span>${SLOT_NAME[s.slot]}</span><b>${last(s.id)}</b><span>${first(s.id)}${s.status ? `, ${s.status.toLowerCase()}` : ''}</span><span class="num">${n1(s.proj)}</span></li>` : '')).join('')}</ul></section>`;
    return page('lineup', head, main, side, lineupDock(l, m, now, wb, moved));
  }
  const kickSay = (l, id) => { const w = windows.find((x) => x.order === row(l, id).order); return w.kick.startsWith('Sun') ? `at ${hhmm(w.at)}` : 'Monday'; };
  function lineupDock(l, m, now, wb, moved) {
    if (S.lift) { const r = row(l, S.lift), lk = M.locked(r); return `<div><h2>${last(S.lift)} ${lk ? 'is locked' : 'is up'}</h2><p>${lk ? 'His game was Thursday, so he stays where he is.' : 'Tap an outlined magnet to swap places. The number is the change in points.'}</p></div><div class="row even"><button type="button" class="btn quiet" data-act="player" data-id="${S.lift}">See player</button><button type="button" class="btn quiet" data-act="drop">Put him back</button></div>`; }
    if (m.swaps.length) return `<div class="row"><button type="button" class="btn" data-act="apply">Put in the best lineup</button>${moved ? '<button type="button" class="btn quiet" data-act="undo">Undo</button>' : `<p class="aside-p">${pct(now)} becomes <b>${pct(wb)}</b></p>`}</div>`;
    if (moved) return `<div class="row"><button type="button" class="btn" data-act="copy-lineup" data-id="${l.id}">${S.copied[l.id] ? 'Copy it again' : 'Copy lineup and open Sleeper'}</button><button type="button" class="btn quiet" data-act="undo">Undo</button></div>`;
    const nx = ranked()[0]; return nx ? `<div class="row"><p>Nothing to change here.</p><button type="button" class="btn" data-act="open-lineup" data-id="${nx.id}">Go to ${short(nx)}</button></div>` : '<p>Nothing to change here, or in any other league.</p>';
  }
  function swapped(l, id, to) {
    const c = cur(l).map((s) => ({ ...s })), at = c.findIndex((s) => s.id === id);
    if ('bench' in to) { c[at].id = to.bench; return c; }
    if (at < 0) { c[to.slot].id = id; return c; }
    [c[at].id, c[to.slot].id] = [c[to.slot].id, c[at].id]; return c;
  }
  function duel(l) {
    const c = cur(l), a = M.total(l, c), sa = Math.sqrt(M.variance(l, c)), b = l.matchup.oppProj, sb = l.matchup.oppSd, lo = 60, hi = 180, x = (v) => ((v - lo) / (hi - lo)) * 100;
    const r = (t, v, s, cls) => `<div class="duel-row"><p><b>${t}</b><span class="num">${Math.round(v)}, usually ${Math.round(v - s)} to ${Math.round(v + s)}</span></p><div class="duel-x"><i class="${cls}" style="left:${x(v - s)}%;width:${x(v + s) - x(v - s)}%"></i><u style="left:${x(v)}%"></u></div></div>`;
    return `<div class="duels" role="img" aria-label="You project ${Math.round(a)}, usually ${Math.round(a - sa)} to ${Math.round(a + sa)}. ${l.matchup.opponent} project ${Math.round(b)}, usually ${Math.round(b - sb)} to ${Math.round(b + sb)}.">${r('You', a, sa, 'y')}${r(l.matchup.opponent, b, sb, 't')}</div>`;
  }

  // ---------- frame ----------
  const SCREENS = { home, next, team, trade, draft, player, lineup };
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
  function bars() {
    const n = S.moment === 'gameday' ? ranked().length + (S.sent.trade ? 0 : 1) : jobs().length;
    if (!tray.children.length) tray.innerHTML = DEST.map(([v, t]) => `<button type="button" data-act="go" data-id="${v}">${t}</button>`).join('');
    const was = $('[aria-current]', tray), is = $(`[data-id="${S.screen}"]`, tray);
    $('[data-id="next"]', tray).innerHTML = `Next${n ? `<sup class="num"> ${n}</sup>` : ''}`; $('[data-id="next"]', tray).setAttribute('aria-label', `Next, ${n} ${n === 1 ? 'decision' : 'decisions'}`);
    if (was !== is) { if (was) was.removeAttribute('aria-current'); is.setAttribute('aria-current', 'page'); slide(tray, was, is); }
    const show = (S.screen === 'team') || (S.screen === 'lineup' && S.moment === 'gameday'); ledge.hidden = !show;
    if (show) {
      const sub = (l) => (S.screen === 'lineup' ? pct(winNow(l)) : ord(l.place)), had = $('[aria-pressed="true"]', ledge), hadId = had && had.dataset.id;
      if (!ledge.children.length) ledge.innerHTML = L.map((l) => `<button type="button" data-act="league" data-id="${l.id}"></button>`).join('');
      L.forEach((l, i) => { const e = ledge.children[i].tagName === 'I' ? ledge.children[i + 1] : $(`[data-id="${l.id}"]`, ledge); e.innerHTML = `${short(l)}<small>${sub(l)}</small>`; e.setAttribute('aria-pressed', l.id === S.league); e.setAttribute('aria-label', `${l.name}, ${S.screen === 'lineup' ? `${pct(winNow(l))} to win` : `${ord(l.place)} of ${l.of}`}`); });
      if (hadId && hadId !== S.league) slide(ledge, $(`[data-id="${hadId}"]`, ledge), $(`[data-id="${S.league}"]`, ledge));
    }
  }
  const sizes = {};
  function measure() { // only touch the page when a height really changed
    const d = $('.dock', board), wide = desk.matches, now = { '--bars': wide ? 0 : $('#bars').offsetHeight, '--dock': wide || !d ? 0 : d.offsetHeight };
    for (const v in now) if (sizes[v] !== now[v]) { sizes[v] = now[v]; document.body.style.setProperty(v, `${now[v]}px`); }
  }
  // Draw the current screen. Magnets that were already on the wall glide to their new places.
  function redraw({ move = false, hero, draw = false, top = false } = {}) {
    const f = document.activeElement, sig = f && board.contains(f) && f.dataset.act ? [f.dataset.act, f.dataset.id, f.dataset.v] : null, inDock = f && !!f.closest('.dock'), before = move ? snapshot(board) : null, y = scrollY, railX = $('#rail', board) && $('#rail', board).scrollLeft;
    board.innerHTML = SCREENS[S.screen](); bars(); measure(); if (S.screen === 'player') charts();
    if (top) scrollTo(0, 0); else if (scrollY !== y) scrollTo(0, y);
    if (S.screen === 'draft') { const r = $('#rail', board), e = $(`[data-chip="${Math.max(0, S.d.made.length - 2)}"]`, r); if (railX != null) r.scrollLeft = railX; if (e) r.scrollTo({ left: e.offsetLeft - r.offsetLeft - (desk.matches ? 26 : 12), behavior: railX == null || calm.matches ? 'auto' : 'smooth' }); }
    const marks = $$('.stage', board).map(readMarks), places = move ? readPlaces(board) : null;
    marks.forEach((m) => drawMarks(m, { draw }));
    if (sig) { const same = $$(`[data-act="${sig[0]}"]`, board).find((e) => e.dataset.id === sig[1] && e.dataset.v === sig[2]) || (inDock && $('.dock button', board)); if (same) same.focus({ preventScroll: true }); }
    if (move) glide(places, before, { hero });
  }
  function go(name, { focus = false, from = null } = {}) {
    if (!SCREENS[name]) return; if (name !== S.screen) { if (S.screen !== 'player') S.from = S.screen; S.lift = null; }
    S.screen = name; clearTimeout(timer); hush(); redraw({ top: true, draw: true });
    document.title = `${DEST.find((d) => d[0] === name)[1]}, War Room`; if (focus) board.focus({ preventScroll: true });
    if (from && name === 'player') { const pl = $('.plate', board), b = pl.getBoundingClientRect(); if (!calm.matches && b.width) pl.animate([{ transform: `translate(${from.left - b.left}px, ${from.top - b.top}px) scale(${from.width / b.width}, ${from.height / b.height})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 380, easing: 'cubic-bezier(.2, .85, .25, 1)' }); }
    if (name === 'draft') runDraft();
    if (name === 'home' && S.moment === 'gameday') rise();
  }
  const seen = {};
  function rise() {
    const h = $('.plot', board).clientHeight;
    for (const l of L) { const now = winNow(l), was = seen[l.id], d = $(`[data-k="disc:${l.id}"]`, board); seen[l.id] = now; if (d && was != null && Math.abs(was - now) > 0.5 && !calm.matches) d.animate([{ transform: `translateY(${((homeY(was) - homeY(now)) / 100) * h}px)` }, { transform: 'none' }], { duration: 800, delay: 260, easing: 'cubic-bezier(.3, .9, .3, 1)', fill: 'backwards' }); }
  }
  window.__go = (name) => go(name);

  let tellTimer = 0, undoIt = null;
  function tell(msg, undo) { undoIt = undo || null; toast.innerHTML = `<span>${msg}</span>${undo ? '<button type="button" data-act="toast-undo">Undo</button>' : ''}`; clearTimeout(tellTimer); tellTimer = setTimeout(hush, 6500); }
  function hush() { toast.textContent = ''; undoIt = null; clearTimeout(tellTimer); }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* file: pages may refuse; fall back */ }
    try { const t = document.createElement('textarea'); t.value = text; Object.assign(t.style, { position: 'fixed', opacity: 0 }); document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch { return false; }
  }
  const lineupText = (l) => `${l.name}, week ${F.week}\n${cur(l).map((s) => `${SLOT_NAME[s.slot]}: ${s.id ? P[s.id].name : 'empty'}`).join('\n')}`;
  const put = (l, lineupNow) => { if (!S.before[l.id]) S.before[l.id] = cur(l); S.lineups[l.id] = lineupNow; S.copied[l.id] = false; };
  const changedKeys = (a, b) => new Set(b.filter((s, i) => a[i].id !== s.id).flatMap((s, i) => [s.id]).concat(a.filter((s) => s.id && !b.some((x) => x.id === s.id)).map((s) => s.id)));
  const undoLineup = (l) => { const was = cur(l); S.lineups[l.id] = S.before[l.id]; delete S.before[l.id]; delete S.copied[l.id]; return changedKeys(was, cur(l)); };

  const ACT = {
    go: (b) => go(b.dataset.id === 'pick' ? 'trade' : b.dataset.id, { focus: true }),
    theme: () => { document.documentElement.dataset.theme = isDark() ? 'light' : 'dark'; redraw(); },
    seg: (b) => {
      const { seg: s, v } = b.dataset, was = $(`[data-seg="${s}"][aria-pressed="true"]`, board), rect = was && was.dataset.v;
      if (rect === v) return;
      if (s === 'moment') { S.moment = v; S.later = []; S.first = null; redraw({ move: true, hero: new Set(L.map((l) => `disc:${l.id}`)), draw: true }); }
      if (s === 'lens') { S.lens = v; redraw({ move: true }); live.textContent = { game: 'Sorted by points a game', value: 'Sorted by market value', age: 'Sorted by age, youngest first' }[v]; }
      if (s === 'plan') { S.plan = v; redraw(); }
      if (s === 'table') { S.trade.after = v === 'after'; const t = F.trade; redraw({ move: true, hero: new Set([`t:${t.give[0].id}`, `t:${t.get[0].id}`, 'pk:2:own']), draw: true }); live.textContent = v === 'after' ? 'Showing both boards after the trade' : 'Showing both boards now'; }
      const now = $(`[data-seg="${s}"][data-v="${v}"]`, board); if (now) slide(now.parentNode, $(`[data-seg="${s}"][data-v="${rect}"]`, board), now);
    },
    league: (b) => { if (b.dataset.id === S.league) return; S.league = b.dataset.id; S.lift = null; hush(); redraw({ move: true, draw: true }); b.focus({ preventScroll: true }); },
    'open-lineup': (b) => { S.league = b.dataset.id; go('lineup', { focus: true }); },
    'open-team': (b) => { S.league = b.dataset.id; go('team', { focus: true }); },
    'to-gameday': () => { S.moment = 'gameday'; go('lineup', { focus: true }); },
    player: (b) => { if (!P[b.dataset.id]) return; const r = b.getBoundingClientRect(); S.player = b.dataset.id; S.week = 9; S.month = 23; go('player', { focus: true, from: r }); },
    noop: () => {},
    shared: () => { S.allShared = !S.allShared; redraw(); },
    later: (b) => { const id = b.dataset.id; S.first = null; S.later = [...S.later.filter((x) => x !== id), id]; redraw({ move: true, draw: true, top: true }); live.textContent = 'Moved to the end of the list'; },
    promote: (b) => { S.first = b.dataset.id; S.later = S.later.filter((x) => x !== b.dataset.id); if (S.screen !== 'next') { go('next', { focus: true }); return; } redraw({ move: true, draw: true, top: true }); board.focus({ preventScroll: true }); },
    apply: () => { const l = byId[S.league], was = cur(l), a = winNow(l); put(l, best(l)); redraw({ move: true, hero: changedKeys(was, cur(l)) }); live.textContent = `Best lineup is on the board. Win chance ${pct(a)} to ${pct(winNow(l))}.`; },
    undo: () => { const l = byId[S.league]; redraw.call(null, { move: true, hero: undoLineup(l), draw: true }); live.textContent = 'Your lineup is back as it was.'; },
    'copy-lineup': async (b) => {
      const l = byId[b.dataset.id], fresh = mv(l).swaps.length > 0, a = winNow(l); if (fresh) put(l, best(l));
      const ok = await copy(lineupText(l)); S.copied[l.id] = true; if (S.first === `lineup:${l.id}`) S.first = null;
      redraw({ move: true, draw: true, top: S.screen === 'next' });
      tell(ok ? `${short(l)} lineup copied. Set it in Sleeper, which opens here in the real app.` : `${short(l)} is ready. This browser blocked copying, so read it off the lineup board.`, fresh ? () => { undoLineup(l); redraw({ move: true, draw: true }); } : null);
      if (fresh) live.textContent = `${short(l)}: ${pct(a)} to ${pct(winNow(l))}`;
    },
    'copy-offer': async () => { const ok = await copy(message()); S.sent.trade = true; redraw(); tell(ok ? 'Offer copied. Nothing is sent until you send it in Sleeper.' : 'This browser blocked copying. The message is at the bottom of this board.'); },
    'toast-undo': () => { const u = undoIt; hush(); if (u) u(); },
    lift: (b) => {
      const l = byId[S.league], id = b.dataset.id, i = +b.dataset.slot;
      if (!S.lift) { S.lift = id; redraw(); return; }
      if (S.lift === id) { S.lift = null; redraw(); return; }
      const t = targets(l), was = cur(l), ok = i >= 0 ? t.slots.has(i) : t.bench.has(id);
      if (!ok) { S.lift = id; redraw(); return; }
      const nextUp = swapped(l, S.lift, i >= 0 ? { slot: i } : { bench: id }), moved = last(S.lift); put(l, nextUp); S.lift = null;
      redraw({ move: true, hero: changedKeys(was, cur(l)), draw: true }); live.textContent = `${moved} moved. Win chance is now ${pct(winNow(l))}.`;
    },
    drop: () => { S.lift = null; redraw(); },
    'more-bench': () => { S.moreBench = !S.moreBench; redraw(); },
    stop: (b) => setPick(b.dataset.v === 'target'),
    'toggle-pick': () => setPick(!S.trade.pick),
    sel: (b) => { S.d.sel = b.dataset.id || null; redraw(); },
    find: (b) => { const e = $(`.wall-board [data-id="${b.dataset.id}"]`, board); if (e) { e.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' }); e.focus({ preventScroll: true }); } },
    'draft-pause': () => { S.d.run = !S.d.run; redraw(); live.textContent = S.d.run ? 'Draft running' : 'Draft paused'; runDraft(1200); },
    'draft-skip': () => { let n = 0; while (S.d.made.length < D.order.length && D.order[S.d.made.length].team !== ME) { S.d.made.push(M.scripted(S.d.made.length, taken())); n++; } S.d.sel = null; S.d.left = D.clockSeconds; S.d.run = true; redraw({ draw: true }); live.textContent = `Skipped ${n} ${n === 1 ? 'pick' : 'picks'}. You are on the clock.`; runDraft(); },
    'draft-take': async (b) => { const id = b.dataset.id; await copy(pros[id].name); clearTimeout(timer); S.d.wait = id; redraw(); setTimeout(() => { if (S.d.wait === id) { pickIn(id); tell(`Sleeper shows your pick: ${pros[id].name}.`); } }, 1300); },
    'draft-reset': () => { S.d = { made: D.script.slice(0, D.startAt), got: [], sel: null, run: true, left: D.clockSeconds, wait: false, note: '' }; redraw({ draw: true, top: true }); runDraft(); },
    'find-player': () => { sheet.innerHTML = `<div class="top"><h1 id="sheet-title" class="h2">Find a player</h1><button type="button" class="btn quiet" data-act="close">Close</button></div><label class="vh" for="q">Name</label><input id="q" type="search" placeholder="Name" autocomplete="off" autofocus><div class="finder" id="hits">${finder()}</div>`; sheet.showModal(); },
    found: (b) => { sheet.close(); ACT.player(b); },
    close: () => sheet.close(),
  };
  function setPick(on) { if (on === S.trade.pick) return; S.trade.pick = on; redraw({ move: true, hero: new Set(['pk:2:own']), draw: true }); live.textContent = `${on ? 'Your 2028 second is in the offer' : 'Your 2028 second is out of the offer'}. ${weightSay()}`; }

  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b); });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'q') $('#hits').innerHTML = finder(e.target.value);
    if (e.target.id !== 'weight') return;
    S.trade.w = e.target.value / 100; const d = M.deal(S.trade.pick); e.target.style.setProperty('--at', `${e.target.value}%`); e.target.setAttribute('aria-valuetext', weightSay());
    $('#verdict').innerHTML = verdictBox(d); $('#zones').innerHTML = zones(d);
  });
  // Lineup magnets can be dragged: with a mouse at once, with a finger after a short press so the page still scrolls.
  // Tapping a magnet and then a place does exactly the same thing.
  let drag = null, justDragged = false;
  function pickUp() {
    if (!drag) return; const l = byId[S.league]; if (S.lift) { S.lift = null; redraw(); drag.b = $(`.field [data-id="${drag.id}"]`, board); }
    S.lift = drag.id; const t = targets(l), c = cur(l); drag.on = true; drag.y0 = scrollY; drag.b.classList.add('up', 'held');
    for (const e of $$('.field .strip', board)) { const i = +e.dataset.slot, id = e.dataset.id; if (e === drag.b) continue; const ok = i >= 0 ? t.slots.has(i) : t.bench.has(id); e.classList.toggle('can', ok); e.classList.toggle('dim', !ok); if (ok) { const d = signed(M.r1(M.total(l, swapped(l, drag.id, i >= 0 ? { slot: i } : { bench: id })) - M.total(l, c)), 1), v = $('.big', e) || $('.v', e); if (v) v.textContent = d; } }
    for (const w of $$('.wax', board)) w.style.opacity = 0; if (navigator.vibrate) navigator.vibrate(8);
  }
  function carry(x, y) {
    drag.lx = x; drag.ly = y; drag.b.style.transform = `translate(${x - drag.x}px, ${y - drag.y + scrollY - drag.y0}px) scale(1.05)`;
    drag.b.style.pointerEvents = 'none'; const over = document.elementFromPoint(x, y), t = over && over.closest('.field .strip.can'); drag.b.style.pointerEvents = '';
    if (t !== drag.over) { if (drag.over) drag.over.classList.remove('over'); if (t) t.classList.add('over'); drag.over = t; }
    cancelAnimationFrame(drag.raf); const low = innerHeight - (sizes['--bars'] + sizes['--dock'] || 60) - 40, step = y < 70 ? -9 : y > low ? 9 : 0;
    if (step) drag.raf = requestAnimationFrame(() => { if (drag && drag.on) { scrollBy(0, step); carry(drag.lx, drag.ly); } });
  }
  function letGo(cancel) {
    const d = drag; drag = null; if (!d) return; clearTimeout(d.t); cancelAnimationFrame(d.raf); if (!d.on) return; justDragged = true; setTimeout(() => { justDragged = false; }, 60);
    const l = byId[S.league], over = !cancel && d.over, was = cur(l), before = snapshot(board); S.lift = null;
    if (over) put(l, swapped(l, d.id, +over.dataset.slot >= 0 ? { slot: +over.dataset.slot } : { bench: over.dataset.id }));
    d.b.style.transform = ''; redraw({ draw: !!over }); glide(readPlaces(board), before, { hero: over ? new Set([over.dataset.id]) : undefined });
    if (over) live.textContent = `${last(d.id)} moved. Win chance is now ${pct(winNow(l))}.`;
  }
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.field .strip'); if (!b || e.button || S.screen !== 'lineup' || M.locked(row(byId[S.league], b.dataset.id))) return;
    drag = { b, id: b.dataset.id, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', on: false, t: 0 }; if (!drag.mouse) drag.t = setTimeout(pickUp, 260);
  });
  document.addEventListener('pointermove', (e) => { if (!drag) return; const far = Math.hypot(e.clientX - drag.x, e.clientY - drag.y); if (!drag.on) { if (drag.mouse && far > 5) pickUp(); else if (!drag.mouse && far > 9) { clearTimeout(drag.t); drag = null; return; } } if (drag && drag.on) carry(e.clientX, e.clientY); });
  document.addEventListener('touchmove', (e) => { if (drag && drag.on) e.preventDefault(); }, { passive: false });
  document.addEventListener('pointerup', () => letGo(false)); document.addEventListener('pointercancel', () => letGo(true));
  document.addEventListener('click', (e) => { if (justDragged) { e.stopPropagation(); e.preventDefault(); justDragged = false; } }, true);
  let dragging = null;
  document.addEventListener('pointerdown', (e) => { const c = e.target.closest('.chart'); if (c) { dragging = c; scrub(c, e.clientX); } });
  document.addEventListener('pointermove', (e) => { const c = e.target.closest && e.target.closest('.chart'); if (dragging) scrub(dragging, e.clientX); else if (c && e.pointerType === 'mouse') scrub(c, e.clientX); });
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, () => { dragging = null; });
  document.addEventListener('keydown', (e) => {
    const c = e.target.closest && e.target.closest('.chart'); if (c && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); scrub(c, 0, e.key === 'ArrowLeft' ? -1 : 1); }
    if (e.key === 'Escape' && S.lift) { S.lift = null; redraw(); }
  });
  if (!('closedBy' in HTMLDialogElement.prototype)) sheet.addEventListener('pointerup', (e) => { const r = sheet.getBoundingClientRect(); if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right || e.clientY > r.bottom) sheet.close(); });
  let raf = 0; const again = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { measure(); if (S.screen === 'player') charts(); pencil($$('.stage', board), { draw: false }); }); };
  let width = innerWidth; addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; again(); } });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => redraw());
  go('home'); document.fonts.ready.then(again);
})();
