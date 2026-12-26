// League renewal: every per-league setting is keyed by Sleeper's league_id, and a renewed league gets a new id.
// These are the lead's own checks of inheritPatch (written apart from the research lab's audit tests), one per
// real-life situation: leagues renewing on different days, a switch before all of them renewed, a failed load,
// a season typed in Setup, going back to last season, a missing or shared predecessor, and running it twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inheritPatch, CARRIED_MAPS } from '../js/lib/rollover.js';

// Two 2026 leagues with every carried setting filled in, as the owner would have them.
const OLD = { A: 'A26', B: 'B26' };
function season2026() {
  const s = { season: '2026', inheritedLeagues: [] };
  s.leagueTypes = { A26: 'dynasty', B26: 'redraft' };
  s.commishFlags = { A26: true };
  s.assignments = { A26: 'p_dyn', B26: 'p_red' };
  s.thresholds = { A26: 12, B26: 30 };
  s.weeklyAssignments = { A26: 'w_tep', B26: 'w_def' };
  s.tiebreakers = { A26: 'h2h' };
  s.divisionModes = { B26: 'div' };
  return s;
}
const renewed = (id, prev) => ({ league_id: id, previous_league_id: prev, name: `League ${id}` });
const apply = (s, leagues) => ({ ...s, ...inheritPatch(s, leagues) });
const carriedFor = (s, id) => Object.fromEntries(CARRIED_MAPS.map((m) => [m, s[m]?.[id]]).filter(([, v]) => v !== undefined));

test('every carried setting follows a renewed league: profile, type, commish, alert limit, weekly set, tiebreaker, divisions', () => {
  const s = apply(season2026(), [renewed('A27', OLD.A), renewed('B27', OLD.B)]);
  assert.deepEqual(carriedFor(s, 'A27'), carriedFor(s, 'A26'));
  assert.deepEqual(carriedFor(s, 'B27'), carriedFor(s, 'B26'));
});

test('leagues renewing on different days each inherit when they first appear, after the switch too', () => {
  let s = apply(season2026(), [renewed('A27', OLD.A)]);      // January: only A renewed, owner switches
  assert.equal(s.assignments.A27, 'p_dyn');
  assert.equal(s.assignments.B27, undefined);
  s = apply(s, [renewed('A27', OLD.A), renewed('B27', OLD.B)]); // March: B renews
  assert.equal(s.assignments.B27, 'p_red');
  assert.equal(s.thresholds.B27, 30);
});

test('a failed load in between changes nothing and loses nothing', () => {
  let s = apply(season2026(), [renewed('A27', OLD.A)]);
  const before = structuredClone(s);
  s = apply(s, []);            // Sleeper did not answer: main.js passes nothing on (or an empty list)
  s = apply(s, undefined);
  assert.deepEqual(s, before);
  s = apply(s, [renewed('A27', OLD.A), renewed('B27', OLD.B)]);
  assert.equal(s.leagueTypes.B27, 'redraft');
});

test('the same result whether the season came from the Home offer or was typed in Setup (same function, same input)', () => {
  const viaHome = apply(season2026(), [renewed('A27', OLD.A), renewed('B27', OLD.B)]);
  const viaSetup = apply({ ...season2026(), season: '2027' }, [renewed('A27', OLD.A), renewed('B27', OLD.B)]);
  for (const m of CARRIED_MAPS) assert.deepEqual(viaSetup[m], viaHome[m], m);
});

test('going back to last season finds its settings untouched', () => {
  const start = season2026();
  const s = apply(start, [renewed('A27', OLD.A), renewed('B27', OLD.B)]);
  for (const m of CARRIED_MAPS) for (const id of ['A26', 'B26']) assert.equal(s[m]?.[id], start[m]?.[id], `${m}.${id}`);
  // and loading 2026 again does not pull anything back onto the old ids
  const back = apply(s, [{ league_id: 'A26', previous_league_id: 'A25' }, { league_id: 'B26', previous_league_id: 'B25' }]);
  for (const m of CARRIED_MAPS) assert.deepEqual(back[m], s[m], m);
});

test('idempotent: a second run carries nothing again, and a setting the owner cleared stays cleared', () => {
  let s = apply(season2026(), [renewed('A27', OLD.A)]);
  const once = structuredClone(s);
  s = apply(s, [renewed('A27', OLD.A)]);
  assert.deepEqual(s, once);
  const { A27, ...rest } = s.thresholds;  // owner removes the 2027 alert limit on purpose
  s = { ...s, thresholds: rest };
  s = apply(s, [renewed('A27', OLD.A)]);
  assert.equal(s.thresholds.A27, undefined);
});

test('never overwrites a value the new league already has', () => {
  const start = { ...season2026(), assignments: { A26: 'p_dyn', A27: 'p_new' } };
  const s = apply(start, [renewed('A27', OLD.A)]);
  assert.equal(s.assignments.A27, 'p_new');
  assert.equal(s.leagueTypes.A27, 'dynasty');  // the other maps still come along
});

test('first run after the update: leagues that already have settings of their own take nothing', () => {
  const start = season2026();
  delete start.inheritedLeagues;               // a phone that never ran the new code
  start.leagueTypes.A27 = 'dynasty';           // the owner already set up A27 by hand, and removed its alert limit
  const s = apply(start, [renewed('A27', OLD.A), renewed('B27', OLD.B)]);
  assert.equal(s.thresholds.A27, undefined);
  assert.equal(s.thresholds.B27, 30);          // B27 had nothing of its own: it inherits
  assert.deepEqual(s.inheritedLeagues.sort(), ['A27', 'B27']);
});

test('no predecessor, or one the app never knew: nothing is invented', () => {
  const s = apply(season2026(), [{ league_id: 'N27', previous_league_id: null }, renewed('X27', 'X26')]);
  for (const m of CARRIED_MAPS) { assert.equal(s[m]?.N27, undefined); assert.equal(s[m]?.X27, undefined); }
});

test('two new leagues naming the same predecessor both get its settings (Sleeper allows a split)', () => {
  const s = apply(season2026(), [renewed('A27', OLD.A), renewed('A27b', OLD.A)]);
  assert.equal(s.assignments.A27, 'p_dyn');
  assert.equal(s.assignments.A27b, 'p_dyn');
});

test('chains over two seasons: 2028 inherits what 2027 has', () => {
  let s = apply(season2026(), [renewed('A27', OLD.A)]);
  s = { ...s, thresholds: { ...s.thresholds, A27: 15 } };  // changed during 2027
  s = apply(s, [renewed('A28', 'A27')]);
  assert.equal(s.thresholds.A28, 15);
  assert.equal(s.assignments.A28, 'p_dyn');
});

test('survives a backup round trip: the record of inherited leagues is plain JSON', () => {
  const s = apply(season2026(), [renewed('A27', OLD.A)]);
  const restored = JSON.parse(JSON.stringify(s));
  assert.deepEqual(apply(restored, [renewed('A27', OLD.A), renewed('B27', OLD.B)]).assignments,
    apply(s, [renewed('A27', OLD.A), renewed('B27', OLD.B)]).assignments);
});
