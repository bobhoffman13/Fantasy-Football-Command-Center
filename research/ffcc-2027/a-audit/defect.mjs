// One test per defect, usable twice. Today it proves the defect exists; after the fix it is the regression test.
//   node --test "research/ffcc-2027/a-audit/**/*.test.mjs"                       passes while the app still has the defect
//   FFCC_EXPECT_FIXED=1 node --test "research/ffcc-2027/a-audit/**/*.test.mjs"   passes once the app is fixed
//   FFCC_EXPECT_FIXED=A1-03,A2-01 ...                                            same, for some defects only
import { test } from 'node:test';

const flag = process.env.FFCC_EXPECT_FIXED || '';
const fixed = (id) => flag === '1' || flag.split(',').includes(id);

// run() returns whatever the app produces; now(result) asserts today's wrong behaviour; want(result) asserts the right one.
export function defect(id, title, { run, now, want }) {
  test(`[${id}] ${title} (${fixed(id) ? 'expected behaviour' : 'defect reproduced'})`, async () => {
    const result = await run();
    await (fixed(id) ? want : now)(result);
  });
}
