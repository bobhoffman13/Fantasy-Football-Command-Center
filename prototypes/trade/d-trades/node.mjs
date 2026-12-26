// Node-only helper: a trade desk with the lab's shared parameter files. In a browser, fetch the same JSON files and pass them in.
import { existsSync, readFileSync } from 'node:fs';
import { aging, picks } from '../b-valuation/params.mjs';
import { leagueKind } from '../../../test/shared/js/league.mjs';
import { createTradeDesk, realPrices } from './desk.mjs';

const read = (rel) => { const u = new URL(rel, import.meta.url); return existsSync(u) ? JSON.parse(readFileSync(u)) : null; };
export const measured = read('./params.json'); // values measured by this workstream and by R1, with their source labels
export const market = read('../r-real-leagues/markets/results/market_params.json'); // R1, REAL
// list: any price list (keys in order, or key -> value); only its order counts, see desk.mjs. This is the way for the app's own FantasyCalc values.
// prices: 'real' judges deals at the prices real managers paid (dynasty only) instead of adding up consensus values. It fits the lab's expert consensus, not other lists.
export const deskFor = (L, { prices, ...opts } = {}) => { const byRank = opts.list && leagueKind(L.league) === 'dynasty', r = prices === 'real' && !byRank && market && leagueKind(L.league) === 'dynasty' ? realPrices(market, L.league) : null, base = { ...(measured?.params ?? {}) }; if (byRank) for (const k of ['starPremium', 'fairRatio', 'maxRatio']) delete base[k]; return createTradeDesk(L, { aging, picks, ...(r ? { realPrice: r.realPrice } : {}), ...opts, params: { ...base, ...(r?.params ?? {}), ...(opts.params ?? {}) } }); };
