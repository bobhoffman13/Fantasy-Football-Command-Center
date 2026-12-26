# Test fixtures: all synthetic

Every file here is invented by a seeded generator. None is a copy of a paid rankings export.
A few real names are kept on purpose because tests look them up (see `test/fixtures-synthetic.test.mjs`); all their numbers are invented.

| File | Content |
|---|---|
| qb-week1-half.csv | synthetic QB weekly rankings |
| flex-week1-half.csv | synthetic RB/WR/TE weekly rankings |
| dst-week12-half.csv | synthetic defense weekly rankings (real team names, invented numbers) |

A new CSV here must be listed in this table, or the test `[A3-24]` fails.
