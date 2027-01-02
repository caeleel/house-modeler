---
paths:
  - 'houses/*/{reminders,buy,labor,estimate,terms}.json'
  - 'app/{reminders,estimate}.js'
---

# Reminders, Buy list, Estimate

**Reminders.** The Build tab has two lists, picked in the left panel and shown large on the right: Reminders and Buy list (and, under them, the construction documents).
Reminders is the house's `reminders.json`: `[{ id, for, text, detail }]`, `for` = the heading it stands under ('To decide', 'Before buying', 'Builder', 'Engineer', 'City or architect', ...; yours to choose, items under one heading together), `text` = one short plain sentence that says what to do, `detail` = why, or the numbers.
Whenever you tell the user that something must be checked, asked, bought right or passed on to a builder, add it here as well as in NOTES.md, and correct or remove your own open items when the design changes.
No reminder about furniture and other loose things: they are only staging (user); what is built in counts.
No reminder for an open choice: those stand in the left panel of Walk and Overview.
The user checks one off (`done`: date) or takes it away for good (`dismissed`: date): leave those entries, do not write them again under another id, and read them as answers.
The user's own are under 'My own' (`mine-1`, ...): do not reword them.

**Buy list.** `buy.json`: every product and material that gets built in or fixed in place, nothing loose (furniture, bedding, books, pots) and none of the builder's own supplies (framing, concrete, insulation, wire, pipe): `[{ id: 'buy-...', for, trade, text, product: { make, model, no, url }, qty, price, detail, pick, choice, check }]`.
`for` = heading, `text` = the thing in a few plain words, `qty` and `price` = short texts, `pick: true` = no product or maker chosen yet (shows "To pick"), `choice` = id of an open option it depends on (the page adds what is showing), `check` = ids of reminders to look at before ordering (shown until they are checked off, so do not repeat them in `detail`).
Only checked products and prices.
Whenever a built-in thing is added, changed or dropped in the design, change its entry too.
`done`, `dismissed` and 'My own' work as in the reminders.
Every entry also gets a `cost: { n, unit, each, note }` (numbers; `unit` in the singular as one buys it: 'sheet', 'sq ft', 'gallon', 'each'; `note` = what the price assumes): your reasonable guess, unlike `price`, which is only for prices you checked.
On the Buy list it shows as the placeholder of a price field (user); what they type there counts in the estimate too.

**Estimate.** The third item of the Build tab is laid out like a general contractor's estimate (user; `app/estimate.js`): trades in the order of the usual CSI numbers, each folding to one line with its sum, work and materials together; then sales tax on the material lines, overhead, profit and the contract price; then, outside the contract, the owner's own costs (design, engineer, permits) and a reserve.
Every row has a checkbox that takes it out of the sums, and quantities, prices and percentages can be typed over.
Its rows are the buy list and the house's `labor.json`: `[{ id: 'labor-...', for, trade, kind, text, cost }]`, with the same `cost` ('hour', 'sq ft', 'job'); builder's supplies and fees that are not on the buy list are counted there, in the price of the work, as builders do (user).
Every row of both files needs a `trade`, a key of `TRADES` (`'owner'` = outside the contract; the model check names rows without one).
`kind` of work: none = labor alone, 'both' = with its material, 'sub' = a subcontractor's price, 'fee'.
A buy row with `pick` shows as an Allowance.
General conditions include site supervision, for as long as the job is guessed to take.
`terms.json`: `{ rates: { tax, overhead, profit, reserve } (percent; standard ones in RATES), basis, excluded: ['what the price leaves out', ...] }`: keep basis and exclusions true as the design changes.
Measure quantities in the model, and keep these files in step with the design.
What the user unchecks or types over is in `estimate.json` (`{ off: [ids], set: { id: { n, each } } }`, percentages under `rate-tax`, `rate-overhead`, `rate-profit`, `rate-reserve`): theirs, leave it alone, and say so when a guess you change is covered by a number of theirs.
