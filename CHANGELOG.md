# Changelog

What changed in Stockpit, newest first. Each line links the pull request that shipped it.
Versions follow [Semantic Versioning](https://semver.org); every version is also a GitHub release.

## v0.2.0 - 2026-12-27

The second tagged version. It collects everything shipped from 15 to 27 December 2026.

### Website, API and Telegram

- The first holder vote is on /token: three features, one vote per wallet holding 1,000,000 $STOCKPIT, one free signature. The
  count is public while it runs, and every balance is read again when it closes
  ([#72](https://github.com/Stockpit/stockpit-app/pull/72)).
- A daily summary in Telegram for wallets holding 5,000,000 $STOCKPIT, every day at 4:15 PM New York time: equity, open
  positions, what closed in 24 hours and the funding received. `/summary` shows it now and `/summary off` stops it. Orders,
  stops and safety messages still go to every linked chat ([#72](https://github.com/Stockpit/stockpit-app/pull/72)).
- NVDA in the app shows what an hour of an Nvidia H100 rents for, from the FLOPX index, with the time of its last update. It
  is an asking price for background only: no rule or order reads it ([#71](https://github.com/Stockpit/stockpit-app/pull/71)).
- The dates on the Roadmap page are GitHub's own merge times, read when the page opens. They were typed in before the merge
  and could be a day off ([#70](https://github.com/Stockpit/stockpit-app/pull/70)).
- /token and the new `/api/v1/holders` say what holding $STOCKPIT adds, with what is live kept apart from what is planned
  ([#69](https://github.com/Stockpit/stockpit-app/pull/69)).
- From Dec 15 to Jan 1 the logo wears a Christmas hat and it snows on the candles of the home page. Visitors who turn
  animations off see no falling snow ([#67](https://github.com/Stockpit/stockpit-app/pull/67)).
- When Hyperliquid refuses a read because of too many requests, Stockpit waits a moment and asks again, up to twice
  ([#66](https://github.com/Stockpit/stockpit-app/pull/66)).
- The markets table shows each stock's funding on Hyperliquid beside Lighter's, or "not listed". Market names stay in view
  when the table is scrolled sideways on a phone ([#65](https://github.com/Stockpit/stockpit-app/pull/65)).
- The MCP server reads funding on Hyperliquid next to Lighter: `compare_funding` puts both side by side for the 32 stocks
  listed on both, and `get_funding_history` takes `venue: hyperliquid` for up to 30 days of hours
  ([#64](https://github.com/Stockpit/stockpit-app/pull/64)).
- A Roadmap page in the header: what is planned, then every shipped change a visitor can see with its pull request, and how
  many changes GitHub counts ([#62](https://github.com/Stockpit/stockpit-app/pull/62)).

### Agent and trading

- Autopilot opens positions only for wallets holding 1,000,000 $STOCKPIT. At launch we said it was free for every wallet;
  this changes that. The server reads the balance when you turn it on and once a day. Under that amount it opens nothing
  new and your exits keep running. Ask first and every safety tool need no token
  ([#69](https://github.com/Stockpit/stockpit-app/pull/69)).
- The engine refuses a trade that Lighter would liquidate before its stop, in both modes and for your own order. It says how
  many dollars are missing, or uses the next market that fits. Before, the ticket only warned
  ([#68](https://github.com/Stockpit/stockpit-app/pull/68)).
- Before there is an agent, the line under the setup steps says what your rule would do on the markets you picked. It named
  the best of all stock perps before, also when you had picked only NVDA. A market Lighter's limits rule out is now named
  with the reason ([#63](https://github.com/Stockpit/stockpit-app/pull/63)).
- The app is now one screen, laid out like a trading terminal: every market on top, one market's chart with the agent's
  trades beside it, and the agent with its rule and Stop on the right. Drag the edges to resize a pane, put it away, or
  maximize it; the browser remembers the layout. On phones the trades are a tab and the agent opens from the bottom
  ([#61](https://github.com/Stockpit/stockpit-app/pull/61)).
- A click on the market's name opens every market with a search box, and the line of markets on top can be dragged
  ([#61](https://github.com/Stockpit/stockpit-app/pull/61)).
- A Backtest tab under the chart runs the rule on the last 30 days of the market on the chart, also before there is an agent.
  It used to sit at the bottom of the rule editor ([#61](https://github.com/Stockpit/stockpit-app/pull/61)).
- Changing the agent's markets waits while something is open in a market you drop. Before, the new key could not close
  that position, not even at its stop, and the agent could open another one beside it
  ([#61](https://github.com/Stockpit/stockpit-app/pull/61)).
- The chart marks where the agent bought and sold, draws your stop and entry, and shows past funding against your rule's
  levels. Drag it to look back and scroll to zoom ([#61](https://github.com/Stockpit/stockpit-app/pull/61)).
- The AI note has its own tab, with who wrote it and its receipt ([#61](https://github.com/Stockpit/stockpit-app/pull/61)).
- A command line at the bottom takes stop, start, approve, a market, or a change to the rule in plain words, and lists
  what it understands ([#61](https://github.com/Stockpit/stockpit-app/pull/61)).
- Positions close by themselves in both modes: at your stop, take profit or close level, or all at once when you press
  Stop. Close now and Close position are gone, because Stop does the same from our server ([#60](https://github.com/Stockpit/stockpit-app/pull/60)).
- Results count the open position: closed trades, funding, fees, what is open now, and the total. The position card shows
  profit or loss on your margin and funding since it opened
  ([#59](https://github.com/Stockpit/stockpit-app/pull/59)).
- When Lighter refuses an order because of the country a connection shows, the page says so in plain words
  ([#59](https://github.com/Stockpit/stockpit-app/pull/59)).
- Stop keeps going until nothing is open. If Lighter does not answer, our server tries again every minute, and the page
  and Telegram say what is still open. Before, one failed read could leave a position open under a stopped agent
  ([#58](https://github.com/Stockpit/stockpit-app/pull/58)).
- Autopilot: a close Lighter refuses is tried again every minute instead of stopping the agent with the position open
  ([#58](https://github.com/Stockpit/stockpit-app/pull/58)).
- The order ticket shows the liquidation price before you approve, and warns when it comes before your stop. Stop and take
  profit are also shown in dollars, in the ticket and while you edit the rule
  ([#58](https://github.com/Stockpit/stockpit-app/pull/58)).
- The position card shows your take profit and how far along it is, and a stopped agent's open position stays in sight
  ([#58](https://github.com/Stockpit/stockpit-app/pull/58)).
- **Run on its own** is now called **Autopilot**. The new name changed nothing else
  ([#57](https://github.com/Stockpit/stockpit-app/pull/57)).
- Ask first: your stop loss, take profit and close level now run on our server every minute, also with every page closed.
  Nothing opens until you approve it, and positions you open on Lighter yourself are left alone
  ([#56](https://github.com/Stockpit/stockpit-app/pull/56)).

## v0.1.0 - 2026-12-15

The first tagged version. It collects everything shipped from 1 to 15 December 2026.

### Agent and trading

- Two modes: **Ask first** proposes each order and your browser signs it; **Run on its own** signs and sends orders
  inside your limits from the server ([#3](https://github.com/Stockpit/stockpit-app/pull/3),
  [#4](https://github.com/Stockpit/stockpit-app/pull/4)).
- Rules written in plain words, read by code with no model ([#5](https://github.com/Stockpit/stockpit-app/pull/5)).
- The agent watches every stock perp and holds one position per market
  ([#14](https://github.com/Stockpit/stockpit-app/pull/14), [#16](https://github.com/Stockpit/stockpit-app/pull/16)).
- Account agent with wallet sign-in, free to use ([#20](https://github.com/Stockpit/stockpit-app/pull/20)).
- Rule templates, a 30-day test on real Lighter data, rule history and funding alerts
  ([#24](https://github.com/Stockpit/stockpit-app/pull/24)).
- Take profit beside the stop loss ([#49](https://github.com/Stockpit/stockpit-app/pull/49)).
- The Results card shows funding received, fees paid and the net
  ([#50](https://github.com/Stockpit/stockpit-app/pull/50)).

### Safety and proof

- Setup locks the agent key to the markets you pick and to an expiry date. Only you can withdraw
  ([#2](https://github.com/Stockpit/stockpit-app/pull/2), [#26](https://github.com/Stockpit/stockpit-app/pull/26)).
- Mainnet test showing Lighter refuses a withdrawal from a locked agent key
  ([#30](https://github.com/Stockpit/stockpit-app/pull/30)).
- The agent's own orders of 3-4 December published as proof, also in plain HTML
  ([#35](https://github.com/Stockpit/stockpit-app/pull/35), [#37](https://github.com/Stockpit/stockpit-app/pull/37)).
- Account trades endpoint with links to Lighter's own read ([#29](https://github.com/Stockpit/stockpit-app/pull/29)).
- The server checks its order relay once a day and tells Telegram when it does not answer
  ([#48](https://github.com/Stockpit/stockpit-app/pull/48)).
- Tests run on every push ([#22](https://github.com/Stockpit/stockpit-app/pull/22)).

### AI market note

- A shared market note every 15 minutes, worded by a model on OffRouter in a GPU enclave, with a signed receipt per note
  ([#15](https://github.com/Stockpit/stockpit-app/pull/15), [#23](https://github.com/Stockpit/stockpit-app/pull/23),
  [#34](https://github.com/Stockpit/stockpit-app/pull/34)).

### Website, API and Telegram

- Landing page and markets table with live Lighter data ([#1](https://github.com/Stockpit/stockpit-app/pull/1)).
- Read-only public API and MCP server ([#5](https://github.com/Stockpit/stockpit-app/pull/5),
  [#33](https://github.com/Stockpit/stockpit-app/pull/33)).
- Telegram bot with status, receipts, alerts and `/stop` for its messages
  ([#6](https://github.com/Stockpit/stockpit-app/pull/6), [#40](https://github.com/Stockpit/stockpit-app/pull/40)).
- Docs page with a side menu ([#7](https://github.com/Stockpit/stockpit-app/pull/7),
  [#28](https://github.com/Stockpit/stockpit-app/pull/28)).
- Wallet picker with phone wallets through WalletConnect ([#38](https://github.com/Stockpit/stockpit-app/pull/38)).
- Try a rule without a wallet, and see why a test finds no trades
  ([#43](https://github.com/Stockpit/stockpit-app/pull/43), [#47](https://github.com/Stockpit/stockpit-app/pull/47)).
- The $STOCKPIT contract address on the site ([#51](https://github.com/Stockpit/stockpit-app/pull/51)).
- ERC-8004 agent registration file, agent #26989 on Robinhood Chain
  ([#52](https://github.com/Stockpit/stockpit-app/pull/52)).
