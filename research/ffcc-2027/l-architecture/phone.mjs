// A small phone for the drills: loads, stores, judges the age of everything, and advises line-ups. It shows how the parts of this
// directory fit together. It is not the app and has no screen of its own: screen() returns the sentences.
import { openStore, openDiary, githubFiles, sha } from './vault.mjs';
import { assess, chooseRanking, label, layoutProblem, clockText } from './freshness.mjs';
import { explain } from './explain.mjs';
import { optimalLineup } from '../shared/js/lineup.mjs';
import { sitOutState, OUT } from '../j-data/ladder.mjs';

const rows = (csv) => { const [head, ...l] = csv.trim().split(/\r?\n/).map((x) => x.split(',')); return l.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))); };

export function openPhone({ kv, fetch, clock: device, key, repo, leagues, owner, policy, zone, schedule, appUrl = 'https://app.example/' }) {
  let skew = 0; const clock = () => device() + skew;
  const store = openStore(kv, { now: clock }), diary = openDiary(kv, { now: clock }), files = githubFiles({ repo, key, fetch, wait: async () => {} });
  let problems = [];
  const step = async (what, f) => { try { await f(); } catch (e) { problems.push(`${what}: ${e.message}`); } };
  const sleeper = async (path) => {
    let r; try { r = await fetch(`https://api.sleeper.app/v1${path}`, { signal: AbortSignal.timeout(10000) }); } catch { throw new Error('no answer'); }
    if (!r.ok) throw new Error(`error ${r.status}`); return r.json();
  };
  const keepList = async (slot, text, meta) => {
    const wrong = layoutProblem(text, { need: ['player_id', 'projected_points'], minRows: 50 }); if (wrong) throw new Error(wrong);
    await store.save(slot, Object.fromEntries(rows(text).map((r) => [r.player_id, Number(r.projected_points)]).filter(([, v]) => Number.isFinite(v))), meta);
  };

  // Every source on its own: one failure never stops the others, and an empty or broken answer never replaces a good copy.
  async function refresh() {
    problems = [];
    // The clock of the phone against the time of the app's own web server. (Only answers from the app's own address show their time to the page.)
    try {
      const t = Date.parse((await fetch(appUrl, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(5000) })).headers.get('date'));
      if (Number.isFinite(t)) { skew = Math.abs(t - device()) > 6e5 ? t - device() : 0; await store.seen(clock()); if (skew) problems.push(`The clock of this phone is ${(Math.abs(skew) / 36e5).toFixed(1)} hours ${skew > 0 ? 'behind' : 'ahead'}. I use the time of the web server.`); }
    } catch { /* no connection: the steps below say so */ }
    const at = clock();
    await step('Sleeper, week', async () => { const s = await sleeper('/state/nfl'); if (!s?.season || !s.week) throw new Error('empty answer'); await store.save('week', { season: Number(s.season), week: s.week }, { source: 'Sleeper', at }); });
    for (const l of leagues) await step(`Sleeper, ${l.name}`, async () => { const r = await sleeper(`/league/${l.id}/rosters`), m = Array.isArray(r) && r.find((x) => x.owner_id === owner); if (!m?.players?.length) throw new Error('empty answer'); await store.save(`roster/${l.id}`, { players: m.players, starters: m.starters }, { source: 'Sleeper', at }); });
    await step('Sleeper, injuries', async () => { const p = await sleeper('/players/nfl'), e = Object.entries(p || {}); if (e.length < 100) throw new Error('empty answer'); await store.save('players', Object.fromEntries(e.map(([id, x]) => [id, [x.full_name, x.position, x.injury_status]])), { source: 'Sleeper', at }); });
    await step('PlayerProfiler lists', async () => {
      const m = JSON.parse(await files.read('manifest.json'));
      for (const [path, f] of Object.entries(m.files)) await step(`PlayerProfiler, ${f.kind} list`, async () => {
        const text = await files.read(path); if (await sha(text) !== f.sha256) throw new Error('the file is damaged or half uploaded');
        await keepList(`list/${f.kind}`, text, { source: 'PlayerProfiler', at: f.savedAt, checked: m.updatedAt, season: f.season, week: f.week });
      });
    });
    await step('History job', async () => { const s = JSON.parse(await files.read('status.json')); await store.save('history', s, { source: 'History job', at: s.ranAt }); });
    problems = problems.filter((p) => p !== 'History job: Not found: wrong repository name, or the key may not see it.');
    return problems;
  }
  // By hand, when the PC is off: the owner downloads the file on the phone and picks it here.
  const upload = (text, { at, season, week }) => keepList('list/weekly', text, { source: 'PlayerProfiler, uploaded by hand', at, season, week });

  async function screen() {
    const now = clock(), wk = await store.load('week'), ctx = { now, zone, season: wk.value?.season, week: wk.value?.week, kickoff: schedule[wk.value?.week], lastSeen: await store.lastSeen() };
    const input = async (slot) => { const r = await store.load(slot); return r.value ? { ...r.meta, value: r.value, copy: r.state } : r.state === 'lost' ? { source: 'Saved copy', problem: 'the copy on this phone is damaged' } : null; };
    const status = [], refused = [], decisions = [];
    const list = chooseRanking('weekly', { 'pp-week': await input('list/weekly'), season: await input('list/season') }, ctx, policy), people = await input('players'), inj = assess('injuries', people, ctx, policy), history = await input('history');
    status.push(list.text, `injury status: ${label('injuries', people?.at ? people : null, ctx, policy)}${inj.says.map((x) => `. ${x[0].toUpperCase()}${x.slice(1)}`).join('')}`);
    const mine = (await Promise.all(leagues.map(async (l) => (await store.load(`roster/${l.id}`)).value?.starters || []))).flat(), starters = [...new Set(mine)].filter((id) => people?.value?.[id]).map((id) => ({ id, kickoff: ctx.kickoff, status: people.value[id][2] }));
    if (ctx.kickoff && starters.length) status.push(`starters: ${sitOutState(starters, { now, checkedAt: inj.age == null ? null : people.at }).text}`);
    if (history) { const h = assess('snapshot', history, ctx, policy); if (h.verdict !== 'use') status.push(`history: ${label('snapshot', history, ctx, policy)}. Nothing else depends on it.`); }
    if (ctx.week == null) refused.push('No advice: the current week is unknown, because Sleeper has never answered on this phone.');
    else for (const l of leagues) {
      const r = await input(`roster/${l.id}`), a = assess('rosters', r, ctx, policy);
      if (a.verdict === 'refuse') { refused.push(`${l.name}: no advice, ${a.says.join('; ')}.`); continue; }
      const info = (id) => { const [name, pos, st] = people?.value?.[id] || [id, null, null]; return { id, name, pos, st }; }, team = r.value.players.map(info), starting = r.value.starters.map(info);
      const out = inj.verdict === 'refuse' ? [] : starting.filter((p) => OUT.has(p.st));
      if (list.verdict === 'refuse') { refused.push(`${l.name}: no line-up advice, no usable list for week ${ctx.week}.${out.length ? ` But ${out.map((p) => p.name).join(' and ')} cannot play.` : ''}`); continue; }
      const pts = list.input.value, best = optimalLineup(team.filter((p) => inj.verdict === 'refuse' || !OUT.has(p.st)), l.slots, (p) => pts[p.id] ?? null).starters.map((x) => x.player).filter(Boolean);
      const take = best.filter((p) => !starting.some((x) => x.id === p.id)), drop = starting.filter((p) => p.id !== '0' && !best.some((x) => x.id === p.id));
      if (!take.length) continue;
      const verdicts = [list.verdict, inj.verdict, a.verdict], sum = (x) => x.reduce((s, p) => s + (OUT.has(p.st) ? 0 : pts[p.id] ?? 0), 0);
      decisions.push({ id: `lineup-${ctx.season}-w${ctx.week}-${l.id.toLowerCase()}`, kind: 'lineup', league: l.name, do: { take: take.map((p) => p.name), instead: drop.map((p) => p.name) }, by: new Date(ctx.kickoff).toISOString(), byText: clockText(ctx.kickoff, zone), confidence: verdicts.every((v) => v === 'use') ? 'high' : verdicts.includes('warn') ? 'low' : 'medium',
        facts: [...take.map((p) => ({ of: p.name, what: 'projection', value: pts[p.id] })), { of: null, what: 'gain', value: Math.round(10 * (sum(take) - sum(drop))) / 10 }, ...drop.filter((p) => p.st).map((p) => ({ of: p.name, what: 'status', value: p.st.toLowerCase() }))],
        warnings: [...(list.substitute ? [list.substitute.replace(/\.$/, '')] : []), ...list.says, ...inj.says, ...a.says] });
    }
    return { status, decisions, says: decisions.map((d) => { const e = explain(d); return `${d.league}: ${e.headline} ${e.why} ${e.by}${e.warnings.length ? ` Careful: ${e.warnings.join('. ')}.` : ''}`; }), refused, problems: [...problems], inputs: [{ kind: 'weekly', verdict: list.verdict, text: list.text }, { kind: 'injuries', verdict: inj.verdict, text: status[1] }] };
  }
  return { refresh, screen, upload, store, diary, files };
}
