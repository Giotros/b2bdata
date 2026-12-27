# B2B Data: reading demand from stock movement

**Live demo:** [b2bdata.pages.dev](https://b2bdata.pages.dev)

Most people watch prices. I wanted to watch something quieter: how fast a
supplier's stock is draining.

B2B Data is a snapshot diffing tool for product feeds. You give it two
states of the same catalogue, today and last week say, and it pulls out the
signals hiding between them: price changes, new and vanished products,
low stock warnings, and the one I care about most, stock velocity.

## The mechanism

A supplier's inventory is an indirect demand signal. If a product's stock
drops fast while its price holds, someone is buying it. Probably many
someones. You do not need a competitor's sales data to see that. You need
two snapshots and the discipline to diff them properly.

That is the whole trick: hot seller detection without sales data, only from
the rate at which stock disappears. Everything else in the app exists to
make that diff easy to run and easy to read.

## What it does

- Create a snapshot from an XML feed: upload a file, paste the XML, or give
  it a feed URL
- Compare any two snapshots you saved earlier
- Price increases and drops, stock draining or refilling, products that
  appeared or vanished
- Charts and CSV export of the comparison
- Parsing and diffing run in your browser. Your feed is not stored anywhere.
  The only server piece is a small proxy that fetches a feed URL for you,
  because browsers refuse to read most supplier feeds directly (CORS).

It understands the usual feed shapes: repeated `product`, `item`, `entry`,
`offer`, `listing` or `record` elements with an id or SKU, a name, a price
and a quantity or availability field. Google Shopping style feeds work too.

## Try it with the sample feeds

There are two sample feeds in `public/samples/`: the same small catalogue
one week apart. In week two the headphones drain fast at a steady price,
the keyboard gets cheaper, the webcam sells out, the desk lamp disappears
and a monitor shows up.

1. Run the app (below), open the Create Snapshot tab, upload
   `public/samples/feed-week-1.xml` and press Generate Snapshot. A JSON
   snapshot downloads.
2. Do the same with `public/samples/feed-week-2.xml`.
3. Open the Compare Snapshots tab, pick the week 1 snapshot as the old one
   and week 2 as the new one, and compare.

With your own supplier it is the same loop, just spaced out: snapshot the
feed today, snapshot it again next week, diff the two.

## Run it locally

```bash
npm install
npm run dev
```

That covers the whole app except fetching a feed by URL, which needs the
proxy function. To run that locally as well, build once and serve the build
with Wrangler, which emulates Cloudflare Pages including the functions:

```bash
npm run build
npx wrangler pages dev dist
```

## Deploy on Cloudflare Pages (free, no domain needed)

The repo is ready for Cloudflare Pages. It deploys to a free
`*.pages.dev` address, no custom domain required, and there are no
environment variables to set for the app itself.

Git connected, the normal way:

1. In the Cloudflare dashboard go to Workers & Pages, then Create, then
   Pages, then Connect to Git, and pick this repository. If the repository
   is not listed, the Cloudflare GitHub app does not have access to it yet:
   open the app's Configure link and add this repo to its repository list,
   then come back.
2. Production branch: `main`. Build command: `npm run build`. Build output
   directory: `dist`. Root directory: leave empty.
3. Save and deploy. Cloudflare gives you the `pages.dev` URL when the first
   build finishes. Every push to `main` redeploys from then on.

A few things that are already handled, so you do not have to:

- `functions/api/fetch-xml.js` is the feed proxy as a Pages Function. It
  needs no secrets or bindings.
- `public/_routes.json` limits function invocations to `/api/*`, so static
  files stay plain static files.
- There is no `_redirects` SPA rule on purpose. Pages serves `index.html`
  for unmatched paths by itself, as long as there is no top level
  `404.html`, which is what lets `/terms`, `/privacy`, `/cookies` and
  `/admin` work on refresh and deep links. A catch all redirect rule would
  fight that built in behaviour.
- `wrangler.toml` pins the project name and output directory so the
  dashboard settings and the repo cannot drift apart.

Direct upload instead, if you would rather not connect Git: run
`npm run deploy:pages`. It builds, then uploads `dist` plus the functions
with Wrangler. Note that a direct upload project cannot later be switched
to Git integration, so pick one route and stick with it.

## Analytics is off unless you turn it on

There is an optional, self hosted analytics endpoint at `/api/analytics`
with an admin page at `/admin`. On a fresh deploy it is disabled: events
are accepted and dropped, nothing is stored, and the admin page says so
instead of failing. The app works exactly the same either way.

To enable it, you need both pieces, in this order:

1. Create a KV namespace in the Cloudflare dashboard (Storage & databases,
   then KV) and copy its namespace ID.
2. In `wrangler.toml`, uncomment the `[[kv_namespaces]]` block and paste
   that ID. The binding name must stay `ANALYTICS_KV`. Since the wrangler
   file is the source of truth for bindings, adding the binding only in the
   dashboard will not stick.
3. Add an `ADMIN_PASSWORD` secret to the Pages project (Settings, then
   Variables and secrets). Use a fresh, unique password. Do not reuse one
   that has ever appeared in a file, a chat or an older deployment.
4. Redeploy, then log in at `/admin` with that password.

## Stack

React and Vite with Tailwind, Recharts for the charts, React Router for the
few pages. Two small Cloudflare Pages Functions: the feed proxy and the
optional analytics endpoint. The older `api/` folder holds the previous
Vercel versions of those two functions and is kept for reference only.
Cloudflare does not use it.

## Where this goes

The engine should not care that the input is XML. With field mapping, the
same diff works on JSON and CSV, and on any catalogue like time series:
competitor prices, real estate listings, marketplace inventory. The feed
format changes. The mechanism does not.

## Honest limits

Client side parsing means very large feeds are bounded by the browser, and
the proxy caps a fetched feed at 10 MB. Velocity is a signal, not proof: a
stock drop can also be a warehouse correction or a feed glitch. Treat the
output as a shortlist generator, then verify like a human.

## License

MIT, see [LICENSE](LICENSE).
