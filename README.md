![b2bdata](assets/banner.svg)

# b2bdata: demand, read from stock

**Live demo:** [b2bdata.pages.dev](https://b2bdata.pages.dev)

Suppliers rarely share sales data. They do share a feed, and the feed
carries stock. Photograph it today, photograph it again next week, and the
difference tells you what is selling, how fast, and what is about to run
out. That is the whole idea behind this tool.

![Architecture](assets/architecture.svg)

## The mechanism

Snapshot diffing, with stock velocity at the centre. For every product the
reading works out:

- units drained between the two snapshots, and units per day
- sell through, the share of the starting stock that moved
- days of cover, how long current stock lasts at that pace
- price movement next to the drain, so a discount is not mistaken for demand
- plain signals: hot seller, sold out, restocked, price drop, new in feed,
  left the feed

A product going 35 to 9 in a week at a steady price is a reorder signal.
A product sitting at 400 for a month is a different conversation. Velocity
and cover turn raw counts into that decision.

## What it does

- One click demo with two sample feeds, one week apart
- Capture a snapshot from a feed file (drag and drop works), a feed URL, or
  pasted text. XML, JSON and CSV are all accepted
- Snapshots are kept in your browser, and can be downloaded or imported as
  JSON. No account, no catalogue upload
- Compare any two snapshots and read the result as KPIs, fastest drain,
  and a searchable, filterable table with CSV export
- Field names are detected on their own: common variants for id or SKU,
  title, price and stock, text availability such as in stock, and European
  price formats like 1.234,56

Parsing and diffing run in the browser tab. The only server piece is a
small proxy that fetches a feed URL, because browsers refuse to read most
supplier feeds directly.

## Try it

Open the live demo and press "See it work, one click". The sample catalogue
is in `public/samples/`: in week two the headphones drain fast at a steady
price, the keyboard gets cheaper, the webcam sells out, the desk lamp
vanishes and a monitor shows up.

With your own supplier it is the same loop, just spaced out. Snapshot the
feed today, snapshot it again in a few days, compare. Weekly is a good
rhythm for most catalogues, and the velocity math uses the real time
between snapshots, so irregular gaps still read correctly.

One honest limit: if a supplier restocks between snapshots, drain is
understated. Shorter gaps make the signal cleaner.

Worked readings of the sample catalogue are in [EXAMPLES.md](EXAMPLES.md).

## Run it locally

```bash
npm install
npm run dev
```

Build for production with `npm run build`. The live site runs on Cloudflare
Pages, with the feed proxy and optional analytics as Pages Functions in
`functions/api/`. Analytics stays off unless a KV binding and an
`ADMIN_PASSWORD` secret are configured, and the admin password must be a
fresh one, never a value that was ever committed.

## Stack

React and Vite, plain CSS on top of Tailwind utilities, Lucide icons.
The diffing engine is a dependency free module in `src/lib/engine.js`,
so the mechanism can be read, tested and reused on its own.

## License

MIT. See `LICENSE`.
