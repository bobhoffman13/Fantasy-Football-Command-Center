// The sentences for the answers of lib/advice.js, in one place, so that every screen says the same about the same thing.
// Pure: strings in, strings out.

import { formatKickoff } from './gameclock.js';
import { clockTime } from './asof.js';
import { MIN_GAP } from './rosterrank.js';

const names = (list) => list.map((p) => p.name).join(' and ');
export const points = (n) => `${Number(n).toFixed(1)} point${Number(n).toFixed(1) === '1.0' ? '' : 's'}`;
const time = (ms) => formatKickoff(new Date(ms));

// Why somebody who would hold a slot scores nothing.
export const whyIdle = (p) => (p.startable ? 'has no projection this week (his team is not in your file: probably on bye)'
  : p.questionable ? 'is Questionable, and you set Cautious: Questionable players sit'
  : `cannot play this week${p.reason ? ` (${p.reason})` : ''}`);

export const UNKNOWN_WARNING = 'Kick-off times unavailable: check Sleeper before changing.';
export function clockWarning(chk) {
  if (chk.postponed.length) return `${names(chk.postponed)}'s game looks postponed or delayed: check Sleeper before changing.`;
  if (chk.unknown.length) return UNKNOWN_WARNING;
  if (chk.noGame.length) return `No game found for ${names(chk.noGame)} this week (bye?): check Sleeper before changing.`;
  return null;
}
// "Make this change before Sun 1:00 PM.", or why there is no time to give. null without a clock.
export function byWhen(chk, what = 'Make this change') {
  const warn = clockWarning(chk);
  if (warn) return warn;
  if (!chk.deadline) return null;
  return chk.tentative.length ? `Kick-off time is not final yet (around ${formatKickoff(chk.deadline)}): check Sleeper for the real time.`
    : `${what} before ${formatKickoff(chk.deadline)}.`;
}

// --- start and sit ---
export const swapTitle = ({ in: a, out: b, reason }) => (reason === 'empty' ? `Put ${a.name} into your empty slot`
  : reason === 'unknown' ? `Check ${b.name}: no projection this week` : `Start ${a.name} over ${b.name}`);

// The reason in one short line, for a list of changes. Points are compared only between two players who can both play.
export function swapReason({ in: a, out: b, reason, compare, gain }) {
  const opp = a.weekly?.opponent ? ` · ${a.name} faces ${a.weekly.opponent}` : '';
  if (reason === 'empty') return 'The slot is empty in Sleeper.';
  if (reason === 'unknown') return `${b.name} has no projection in your file: compare them yourself before you change anything.`;
  if (reason !== 'better') return `${b.name} ${whyIdle(b)}${compare === null ? ` · ${a.name} has no projection in your file` : opp}`;
  return compare === 'points' ? `${gain.toFixed(1)} more projected points this week${opp}` : `Ranked ${gain} spot${gain === 1 ? '' : 's'} higher in this league’s rankings.`;
}

// More than one move in Sleeper: in the order in which they work.
export function swapSteps({ steps }) {
  if (!steps.length) return 'This needs more than one move: check the slots in Sleeper.';
  if (steps.length < 2) return null;
  const last = steps[steps.length - 1];
  return `${steps.length} moves in Sleeper: ${steps.slice(0, -1).map((s) => `${s.player.name} from ${s.from} to ${s.to}`).join(', ')}, then ${last.player.name} into ${last.to}.`;
}
// "start X at FLEX", or with somebody moving over first: "put Y into RB and start X at FLEX".
export const startText = (steps) => [...steps.slice(0, -1).map((s) => `put ${s.player.name} into ${s.to}`), ...steps.slice(-1).map((s) => `start ${s.player.name}${projected(s.player)} at ${s.to}`)].join(' and ');
const projected = (p) => (p?.weekly?.proj != null ? ` (${p.weekly.proj.toFixed(1)} projected)` : '');
const upper = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// --- what nobody on the roster can solve ---
export function holeText({ slot, player: p, reason }) {
  if (!p) return `Nobody on your roster can start at ${slot} this week — that slot scores zero unless you add someone.`;
  return reason === 'unknown' ? `${p.name} is not in your weekly file (ranked past its end, or the name did not match), so nobody can compare him. Nobody else on your roster can start at ${slot}.`
    : `${p.name} ${whyIdle(p)}, and nobody on your bench can take the ${slot} slot.`;
}
export const gapsText = (gaps) => `Your weekly rankings have no ${gaps.join(', ')}: a file is missing. Your starters at ${gaps.join(', ')} who can play are left alone until you add it.`;

// --- pickups ---
// What has to go to make room, as a sentence without a leading space.
export function roomText({ room, drop, standsFor }) {
  if (room === 'open') return 'You have a free spot.';
  if (room === 'locked') return 'Your roster is full and nobody on your bench can be dropped before their game: pick someone whose game has not started.';
  if (room === 'oldList') return 'Your roster is full: decide yourself whom to drop, the season list is too old to name one.';
  if (room === 'nobody') return 'Your roster is full: pick someone to drop.';
  return `Drop: ${drop.name}${standsFor ? `, though ${drop.name} would be the one to replace ${standsFor.name}` : ''}.`;
}
// What the drop costs by the owner's own season list. null when it costs nothing, or too little to mean anything.
export const costText = ({ drop, dropCost, unpriced }, add) => (!drop ? null
  : unpriced ? `Your season list has ${drop.name} at #${drop.rank} and does not know ${add.name}: only worth it for this week.`
  : dropCost >= MIN_GAP ? `Your season list has ${drop.name} ${dropCost} spots above ${add.name}: only worth it for this week.` : null);

// "Would start for you this week instead of X: about 4 points more. Drop: Y."
export function pickupText(u) {
  const { out, sits, gain, gainKnown, compare } = u, whole = Math.max(1, Math.round(gain)), add = u.player;
  const gains = compare === 'rank' ? `ranked ${gain} spot${gain === 1 ? '' : 's'} higher.`
    : !gainKnown ? `${out.name} has no projection in your file, so the gain is unknown: check him first.` : `about ${whole} point${whole === 1 ? '' : 's'} more.`;
  return `Would start for you this week${out ? ` instead of ${out.name}: ${gains}` : `${projected(add)}${sits ? ` in place of ${sits.name}` : ''}, in a slot nobody else can fill.`} ${roomText(u)}`;
}

// --- if a questionable starter is ruled out ---
export function ifOutTitle(job) {
  const { player: q, in: a, acquire, both } = job, short = job.alsoFor && !both && !job.helped;
  if (acquire && job.newsRead) return `If ${q.name} is out: add ${acquire.player.name}`;
  if (acquire && a) return short ? `Cover for ${q.name}: add ${acquire.player.name} now` : `Better cover for ${q.name}: add ${acquire.player.name}`;
  if (short && !acquire) return `If ${job.alsoFor.name} and ${q.name} are both out, a slot stays empty`;
  if (a && !short) return `If ${q.name} is out: start ${(job.alsoFor && both) ? both.name : a.name}`;
  return acquire ? `Cover for ${q.name}: add ${acquire.player.name} now` : `If ${q.name} is out, nobody can replace him`;
}

// The branches as short lines: { now, active, out, news }. Each is a sentence or null.
export function ifOutLines(job, now) {
  const { player: q, slot, in: a, steps, better, prepare, alsoFor, both, bothSteps, helped, acquire, kickoff, newsDue, newsRead, actBy } = job;
  const who = alsoFor && both ? both : a, short = alsoFor && !both && !helped;
  const by = actBy ? ` before ${time(actBy)}` : '', addBy = acquire?.startBy ? ` before ${time(acquire.startBy)}` : '';
  const nowBits = [];
  if (acquire) nowBits.push(`Add ${acquire.player.name}${projected(acquire.player)}${acquire.clock.deadline ? ` before ${formatKickoff(acquire.clock.deadline)}` : ''}. ${[roomText(acquire), costText(acquire, acquire.player)].filter(Boolean).join(' ')}`);
  if (prepare) nowBits.push(`Put ${q.name} into ${prepare.to} and ${prepare.with.name} into ${prepare.other}${prepare.by ? ` before ${time(prepare.by)}` : ''}: then ${prepare.in.name} can replace ${q.name}.`);
  const own = !who || short ? null : alsoFor && both ? `${a.name} covers ${alsoFor.name}. If both are out, ${startText(bothSteps)}${by}.` : `${upper(startText(steps))}${by}.`;
  let out;
  if (acquire) out = `${upper(startText(acquire.steps))}${addBy}.${own ? ` Without ${acquire.player.name}: ${alsoFor ? own : `${startText(steps)}.`}` : ''}`;
  else if (own) out = helped ? `${own} If both are out, you also need ${helped.name} (see ${alsoFor.name}).` : own;
  else out = short ? `${a.name} can replace only one of ${alsoFor.name} and ${q.name}: if both are out, a slot stays empty.`
    : better ? `Nobody who plays later can take the ${slot} slot.` : `Nobody on your roster can take the ${slot} slot: it scores zero.`;
  if (newsRead && nowBits.length) out = `${nowBits.splice(0).join(' ')} ${out}`; // only if he is out after all
  const wait = better ? `${better.player.name}${projected(better.player)} plays ${who ? 'better, but ' : ''}before the news${better.kickoff ? `: for ${better.player.name} decide before ${time(better.kickoff)}` : ''}.` : null;
  const news = newsDue == null ? 'Kick-off time unknown: check in Sleeper when the inactive players are named.'
    : newsRead ? `Inactive players were due at ${clockTime(newsDue, now)}. The injuries here were read after that, and ${q.name} is still listed as Questionable, not out. That does not prove that he plays.`
    : now >= newsDue ? `Inactive players were due at ${clockTime(newsDue, now)}. Refresh, or check Sleeper.`
    : `Inactive players are due ${time(newsDue)}, ${q.name} kicks off ${time(kickoff)}.`;
  return { now: nowBits.length ? nowBits.join(' ') : null, active: `${q.name} stays in.`, out, wait, news };
}

// --- this week in all leagues (lib/acrossleagues.js) ---
export function groupTitle({ kind, player: p }) {
  if (kind === 'out') return `${p.name} ${whyIdle(p)}`;
  if (kind === 'unknown') return `No projection for ${p.name} this week`;
  if (kind === 'ifOut') return `${p.name} is Questionable`;
  if (kind === 'add') return `${p.name} is free and would start for you`;
  return kind === 'empty' ? 'Empty starting slots' : 'Better players on your bench';
}
// What to do in one league, in the order of doing it: [sentences]. `when` is the deadline, already in the sentences of an ifOut.
export function groupRowLines({ type, job, fill }, now) {
  if (type === 'change') return [`${swapTitle(job)}.`, job.reason === 'better' ? swapReason(job).replace(/\.?$/, '.') : null, swapSteps(job), byWhen(job.clock, 'Do this')].filter(Boolean);
  if (type === 'add') return [`Add ${job.player.name}. ${pickupText(job)}`, job.steps.length > 1 ? swapSteps(job) : null, byWhen(job.clock, 'Do this')].filter(Boolean);
  if (type === 'hole') {
    const none = job.player ? `Nobody on your bench can take the ${job.slot} slot.` : `Nobody on your roster can start at ${job.slot}.`;
    if (job.reason === 'unknown') return [`Look at him yourself before you change anything. ${none}`];
    return fill ? [none, `Add ${fill.player.name}${projected(fill.player)}. ${roomText(fill)}`, costText(fill, fill.player), fill.steps.length > 1 ? swapSteps(fill) : null, byWhen(fill.clock, 'Do this')].filter(Boolean)
      : [`${none} Look for a free agent.`, byWhen(job.clock, 'Do this')].filter(Boolean);
  }
  const t = ifOutLines(job, now);
  return [t.now && `Now: ${t.now}`, `If ${job.player.name} is out: ${t.out}`, t.wait].filter(Boolean);
}
// "Next on Sleeper's depth chart: X. Yours in A, free in B." A fact beside the advice, not a projection.
export function nextInLineText({ player, spots }) {
  const at = (has) => spots.filter((s) => s.has === has).map((s) => s.name);
  const bits = [at('you').length && `yours in ${at('you').join(', ')}`, at('free').length && `free in ${at('free').join(', ')}`].filter(Boolean);
  return `Next on ${player.team}'s depth chart at Sleeper: ${player.name}${bits.length ? ` (${bits.join('; ')})` : ', on another roster everywhere'}. Your projections do not count on this.`;
}
