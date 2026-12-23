// Node only: loads the parameter files as they are right now. In a browser fetch the same files and call buildModel(raw).
import { readFileSync } from 'node:fs';
import { buildModel } from './model.mjs';
const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
export const loadRaw = () => ({
  base: read('shared/params/base.json'), aging: read('shared/params/aging.json'), weekly: read('shared/params/weekly_dist.json'), picks: read('shared/params/picks.json'),
  horizon: read('b-valuation/results/horizon_decay.json'), replacement: read('b-valuation/results/replacement.json'), season: read('e-models/season/results/season_params.json'),
  market: read('r-real-leagues/markets/results/market_params.json'), pickPrices: read('r-real-leagues/markets/results/pick_prices.json'), persistence: read('r-real-leagues/behaviour/results/persistence.json'), behaviour: read('r-real-leagues/behaviour/results/behaviour_params.json'),
});
let raw = null; export const model = (over = {}, league) => buildModel(raw ??= loadRaw(), over, league);
