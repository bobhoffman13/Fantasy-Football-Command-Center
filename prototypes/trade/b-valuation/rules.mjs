// Where may a player stand on a roster? Pure functions of the league settings Sleeper sends (no Node modules: the engine runs in a browser).
// Names of the settings as Sleeper sends them: reserve_slots, reserve_allow_out / _doubtful / _sus / _na / _dnr / _cov (1 = that injury mark may go on injured
// reserve); taxi_slots, taxi_years, taxi_allow_vets. "IR" and "PUP" are always allowed (no flag exists for them). ASSUMED: the flag names above are all of them,
// and taxi_years N means a player with fewer than N years of experience is eligible (0 or missing counts as 1: rookies only) unless taxi_allow_vets is 1.
// What the rules do NOT know: the taxi deadline, the week a player was put on IR, a player who has recovered but still stands on IR.
const FLAG = { out: 'reserve_allow_out', doubtful: 'reserve_allow_doubtful', sus: 'reserve_allow_sus', na: 'reserve_allow_na', dnr: 'reserve_allow_dnr', cov: 'reserve_allow_cov' };
const on = (x) => x === 1 || x === true || x === '1';
export const reserveSlots = (league) => Math.max(0, Number(league.settings?.reserve_slots) || 0);
export const taxiSlots = (league) => Math.max(0, Number(league.settings?.taxi_slots) || 0);
export const injuryMark = (p) => String(p?.status ?? p?.injury_status ?? '').toLowerCase();
export function irEligible(p, league) {
  const m = injuryMark(p); if (!m) return false; if (m === 'ir' || m === 'pup') return true;
  return FLAG[m] ? on(league.settings?.[FLAG[m]]) : false;
}
export function taxiEligible(p, league) {
  const s = league.settings ?? {}; if (!taxiSlots(league)) return false; if (on(s.taxi_allow_vets)) return true;
  const years = Math.max(1, Number(s.taxi_years) || 0); return p?.exp !== null && p?.exp !== undefined && Number(p.exp) < years;
}
