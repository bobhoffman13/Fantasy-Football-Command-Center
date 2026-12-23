// Writes the synthetic briefing and an answer to it. node research/ffcc-2027/l-architecture/examples/make-example.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { build } from '../briefing.mjs';
const D = JSON.parse(readFileSync(new URL('./decisions.json', import.meta.url))), now = Date.parse('2026-12-23T17:00:00Z');
const b = build(Object.values(D), [{ kind: 'weekly', verdict: 'fallback', text: 'weekly projections: Public expert list, week 16, as of Tue, Dec 22, 9:00 PM (12 hours ago). PlayerProfiler not used: made for week 15, not for week 16' }], { now, id: 'b-2026-12-23-0900' });
writeFileSync(new URL('./briefing.example.json', import.meta.url), JSON.stringify(b, null, 1) + '\n');
writeFileSync(new URL('./proposal.example.json', import.meta.url), JSON.stringify({ format: 'ffcc-proposal', version: 1, id: 'p-2026-12-23-1', briefing: b.id, decision: b.decisions[0].id, kind: 'question', text: 'The list is not from PlayerProfiler. Do you want to load your own list first?', from: 'R2D2', at: '2026-12-23T17:05:00Z' }, null, 1) + '\n');
