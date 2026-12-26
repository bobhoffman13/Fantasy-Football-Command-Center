# Dynasty trade desk (prototype)

Prototype. **Not used by the app**; nothing under `js/` or the trade pages imports it. Kept on a branch to correct and test the engine before any decision on a trade feature.

Origin: copied from the research lab, public branch `claude/brave-babbage-i9qtct`, lab commit `515079e`, files `b-valuation/{engine,params,scalar,trades}.mjs`,
`d-trades/{desk,answer,node,trades}.mjs`, `c-picks/picks.mjs`, their tests, and `shared/params/{aging,picks}.json` (totals only). The shared helpers
(`fixtures`, `league`, `lineup`, `prng`) are the copies in `test/shared/js`.

Left out on purpose: everything measured on paid real-trade exports (`market_params.json`, `pick_prices.json`) and the two tests that read them
("real prices" desk mode then simply stays off). All tests use invented leagues.

Run: `node --test "prototypes/**/*.test.mjs"`.
