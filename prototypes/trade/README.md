# Dynasty trade desk (prototype)

Prototype. On branch `lead/trade-lab` only the hidden "Trade lab" screen (`#/tradelab`, `js/views/tradelab.js`, `js/lib/tradelab.js`) uses it, through `adapter.mjs`, which maps the app's own data to the desk's league shape. The existing trade pages do not use it. Not released.

Origin: copied from the research lab, public branch `claude/brave-babbage-i9qtct`, lab commit `515079e`, files `b-valuation/{engine,params,scalar,trades}.mjs`,
`d-trades/{desk,answer,node,trades}.mjs`, `c-picks/picks.mjs`, their tests, and `shared/params/{aging,picks}.json` (totals only). The shared helpers
(`fixtures`, `league`, `lineup`, `prng`) are the copies in `test/shared/js`.

Left out on purpose: everything measured on paid real-trade exports (`market_params.json`, `pick_prices.json`) and the two tests that read them
("real prices" desk mode then simply stays off). All tests use invented leagues.

Run: `node --test "prototypes/**/*.test.mjs"`.
