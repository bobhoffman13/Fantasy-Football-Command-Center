// Tests of the 2026 audit. Each one describes the right behaviour. The defects in OPEN are known and not repaired: their tests are
// marked "todo", so they neither fail nor count as passed. Repaired one? Delete its id here, then the test counts.
import { test } from 'node:test';

const OPEN = ["A2-08","A2-19","A2-20","A2-21","A2-26","A2-27","A2-28","A2-50","A3-18","A3-19","A3-20","A3-21","A3-17","A3-23","A3-55","A3-35","A3-13","A3-15","A3-16","A3-24","A3-09","A3-10","A3-45","A3-34b","A3-36","A3-37"];

// run() returns whatever the app produces; want(result) says what is right (now(result) described the defect).
export function defect(id, title, { run, want }) {
  test(`[${id}] ${title}`, { todo: OPEN.includes(id) ? 'known, not repaired' : false }, async () => { await want(await run()); });
}
