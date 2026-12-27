# B2B Data — reading demand from stock movement

Most people watch prices. I wanted to watch something quieter: how fast a
supplier's stock is draining.

B2B Data is a snapshot-diffing engine for product feeds. You feed it two
states of the same catalogue — today and last week, say — and it extracts the
signals hiding between them: price changes, new and vanished products,
low-stock warnings, and the one I care about most, stock velocity.

## The mechanism

A supplier's inventory is an indirect demand signal. If a product's stock
drops fast while its price holds, someone is buying it — probably many
someones. You do not need the competitor's sales data to see that. You need
two snapshots and the discipline to diff them properly.

That is the whole trick: hot-seller detection without sales data, only from
the rate at which stock disappears.

## What it does today

- Upload an XML product feed, or fetch one from a URL
- Snapshot it, then compare any two snapshots
- Price movements, stock velocity, hot sellers, low-stock alerts
- New and removed products, charts, CSV export
- Everything runs client-side; your feed never needs a server

## Stack

React + Vite + Tailwind, Recharts for charts. Two small serverless functions
for the XML fetch proxy and optional analytics.

## Run it

```bash
npm install
npm run dev
```

There are sample feeds in the repo, so the demo is one click: load both
samples and watch the diff light up.


## Where this goes

The engine should not care that the input is XML. With field mapping, the
same diff works on JSON and CSV, and on any catalogue-like time series:
competitor prices, real-estate listings, marketplace inventory. The feed
format changes; the mechanism does not.

## Honest limits

Client-side parsing means very large feeds are bounded by the browser.
Velocity is a signal, not proof — a stock drop can also be a warehouse
correction. Treat it as a shortlist generator, then verify like a human.
