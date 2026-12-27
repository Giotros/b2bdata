import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUpDown, Download, FileUp, Flame, GitCompare,
  Link2, Play, Search, ShieldCheck, Sparkles, Trash2, AlertTriangle,
} from 'lucide-react';
import SEO from './components/SEO';
import analytics from './utils/analytics';
import { compareSnapshots, makeSnapshot, parseFeed, rowsToCsv } from './lib/engine';

const STORE_KEY = 'b2bdata.snapshots.v2';
const STATUS = {
  hot: 'Hot seller',
  'sold-out': 'Sold out',
  selling: 'Selling',
  restocked: 'Restocked',
  'price-drop': 'Price drop',
  'price-rise': 'Price rise',
  new: 'New in feed',
  gone: 'Left the feed',
  steady: 'Steady',
};

function loadStored() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.filter((s) => s && Array.isArray(s.products)) : [];
  } catch {
    return [];
  }
}

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const eur = (value) => (value == null ? '-' : `€${value.toFixed(2)}`);

export default function App() {
  const [snapshots, setSnapshots] = useState(loadStored);
  const [comparison, setComparison] = useState(null);
  const [url, setUrl] = useState('');
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sortKey, setSortKey] = useState('score');
  const [consent, setConsent] = useState(() => localStorage.getItem('cookieConsent'));
  const [pickOld, setPickOld] = useState('');
  const [pickNew, setPickNew] = useState('');
  const resultsRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(snapshots.slice(0, 12)));
    } catch {
      setNotice('This browser could not store the snapshot locally. Download it as JSON to keep it.');
    }
  }, [snapshots]);

  useEffect(() => {
    if (consent === 'accepted') analytics.trackPageView();
  }, [consent]);

  const remember = (snapshot) => {
    setSnapshots((prev) => [snapshot, ...prev.filter((s) => s.id !== snapshot.id)].slice(0, 12));
    return snapshot;
  };

  const showComparison = (oldSnap, newSnap) => {
    const result = compareSnapshots(oldSnap, newSnap);
    setComparison(result);
    setFilter('all');
    setQuery('');
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    if (consent === 'accepted') {
      analytics.trackComparisonMade(result.summary.totalChanges, result.summary.newProducts, result.summary.gone);
    }
    return result;
  };

  const runDemo = async () => {
    setError('');
    setBusy('demo');
    try {
      const [week1, week2] = await Promise.all([
        fetch('/samples/feed-week-1.xml').then((r) => r.text()),
        fetch('/samples/feed-week-2.xml').then((r) => r.text()),
      ]);
      const now = Date.now();
      const oldSnap = makeSnapshot(parseFeed(week1).products, 'Demo feed, week 1', new Date(now - 7 * 86400000).toISOString());
      const newSnap = makeSnapshot(parseFeed(week2).products, 'Demo feed, week 2', new Date(now).toISOString());
      showComparison(oldSnap, newSnap);
      setNotice('Demo loaded. Same catalogue, one week apart. Nothing was uploaded anywhere.');
    } catch (err) {
      setError(err.message || 'The demo could not load. Try again in a moment.');
    } finally {
      setBusy('');
    }
  };

  const addFromText = (text, source, hint) => {
    const { products, itemElement } = parseFeed(text, hint);
    const snapshot = remember(makeSnapshot(products, source));
    setNotice(`Snapshot saved in this browser: ${products.length} products from ${source}, read as ${itemElement} entries. Take another one in a few days and compare.`);
    if (consent === 'accepted') analytics.trackSnapshotCreated(source, products.length);
    return snapshot;
  };

  const addFromFile = async (file) => {
    if (!file) return;
    setError('');
    setBusy('file');
    try {
      const text = await file.text();
      // A downloaded snapshot JSON goes straight into the library.
      if (file.name.toLowerCase().endsWith('.json')) {
        const data = JSON.parse(text);
        if (data && Array.isArray(data.products) && data.timestamp) {
          remember({ ...data, id: data.id || `${Date.parse(data.timestamp)}-${file.name}` });
          setNotice(`Snapshot imported: ${data.products.length} products, taken ${data.date || data.timestamp}.`);
          return;
        }
      }
      addFromText(text, file.name.replace(/\.(xml|json|csv)$/i, ''), file.name);
    } catch (err) {
      setError(err.message || 'That file could not be read as a feed.');
    } finally {
      setBusy('');
    }
  };

  const addFromUrl = async (event) => {
    event.preventDefault();
    if (!url.trim()) return;
    setError('');
    setBusy('url');
    try {
      const response = await fetch(`/api/fetch-xml?url=${encodeURIComponent(url.trim())}`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'The feed could not be fetched. Download it and upload the file instead.');
      }
      const host = new URL(url.trim()).hostname.replace(/^www\./, '');
      addFromText(await response.text(), host, url.trim());
      setUrl('');
    } catch (err) {
      setError(err.message || 'The feed could not be fetched.');
    } finally {
      setBusy('');
    }
  };

  const addFromPaste = () => {
    setError('');
    try {
      addFromText(paste, 'Pasted feed');
      setPaste('');
    } catch (err) {
      setError(err.message);
    }
  };

  const comparePicked = () => {
    const oldSnap = snapshots.find((s) => s.id === pickOld);
    const newSnap = snapshots.find((s) => s.id === pickNew);
    if (!oldSnap || !newSnap || oldSnap.id === newSnap.id) {
      setError('Pick two different snapshots, the older one first.');
      return;
    }
    setError('');
    showComparison(oldSnap, newSnap);
  };

  const rows = useMemo(() => {
    if (!comparison) return [];
    let list = comparison.rows;
    if (filter !== 'all') list = list.filter((r) => r.status === filter);
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      list = list.filter((r) => r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q));
    }
    return [...list].sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0));
  }, [comparison, filter, query, sortKey]);

  const topMovers = useMemo(
    () => (comparison ? comparison.rows.filter((r) => r.velocity > 0).slice(0, 6) : []),
    [comparison],
  );
  const maxVelocity = topMovers.length ? Math.max(...topMovers.map((r) => r.velocity)) : 1;

  const chooseConsent = (accepted) => {
    localStorage.setItem('cookieConsent', accepted ? 'accepted' : 'declined');
    setConsent(accepted ? 'accepted' : 'declined');
    analytics.trackCookieConsent(accepted);
  };

  return (
    <>
      <SEO />
      <a className="skip-link" href="#tool">Skip to the tool</a>
      <div className="page">
        <header className="topbar">
          <a className="brand" href="/" aria-label="b2bdata home">
            <span className="brand-mark" aria-hidden="true" />
            b2bdata
          </a>
          <nav aria-label="Main">
            <a href="#tool">Tool</a>
            <a href="#mechanism">Mechanism</a>
            <a href="#faq">FAQ</a>
            <a href="https://github.com/Giotros/b2bdata" target="_blank" rel="noreferrer">GitHub</a>
          </nav>
        </header>

        <main>
          <section className="hero">
            <div>
              <p className="kicker">Snapshot diffing for supplier feeds</p>
              <h1>Demand, read from stock.</h1>
              <p className="lede">
                Suppliers rarely share sales data. They do share a feed, and the feed
                carries stock. Photograph it today, photograph it again next week,
                and the difference tells you what is selling, how fast, and what is
                about to run out.
              </p>
              <div className="hero-actions">
                <button type="button" className="btn btn-primary" onClick={runDemo} disabled={busy === 'demo'}>
                  <Play size={18} aria-hidden="true" />
                  {busy === 'demo' ? 'Loading demo' : 'See it work, one click'}
                </button>
                <a className="btn btn-ghost" href="#tool">
                  Use your own feed <ArrowRight size={18} aria-hidden="true" />
                </a>
              </div>
              <ul className="trust">
                <li><ShieldCheck size={16} aria-hidden="true" /> Runs in your browser</li>
                <li>No account</li>
                <li>XML, JSON and CSV</li>
              </ul>
            </div>
            <aside className="hero-card" aria-label="How a reading looks">
              <p className="hero-card-title">One week between two photographs</p>
              <div className="reading">
                <div><span>Noise cancelling headphones</span><strong>35 → 9</strong></div>
                <div className="bar"><span style={{ width: '74%' }} /></div>
                <p>3.7 units a day at a steady price. About 2 days of cover left. That is a reorder signal, not a guess.</p>
              </div>
              <div className="reading muted">
                <div><span>Webcam 1080p</span><strong>90 → 0</strong></div>
                <div className="bar"><span style={{ width: '100%' }} /></div>
                <p>Sold out inside the week. Whatever demand existed, the shelf missed the end of it.</p>
              </div>
            </aside>
          </section>

          <section id="tool" className="tool" aria-labelledby="tool-title">
            <div className="section-head">
              <h2 id="tool-title">Take a snapshot, then compare</h2>
              <p>Snapshots stay in this browser. Download them as JSON if you want to keep them elsewhere.</p>
            </div>

            {error && (
              <div className="alert alert-error" role="alert">
                <AlertTriangle size={18} aria-hidden="true" /> <span>{error}</span>
              </div>
            )}
            {notice && !error && <div className="alert alert-ok" role="status">{notice}</div>}

            <div className="tool-grid">
              <div className="panel">
                <h3><FileUp size={18} aria-hidden="true" /> 1. Capture a feed</h3>
                <div
                  className={`dropzone${dragging ? ' dragging' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => { e.preventDefault(); setDragging(false); addFromFile(e.dataTransfer.files[0]); }}
                >
                  <p>Drop an XML, JSON or CSV feed here</p>
                  <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()} disabled={busy === 'file'}>
                    {busy === 'file' ? 'Reading feed' : 'Choose a file'}
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xml,.json,.csv,text/xml,application/json,text/csv"
                    className="visually-hidden"
                    aria-label="Upload a feed file"
                    onChange={(e) => { addFromFile(e.target.files[0]); e.target.value = ''; }}
                  />
                </div>
                <form onSubmit={addFromUrl} className="url-form">
                  <label htmlFor="feed-url">Or fetch a feed URL</label>
                  <div>
                    <input
                      id="feed-url"
                      type="url"
                      inputMode="url"
                      placeholder="https://supplier.example/products.xml"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                    />
                    <button type="submit" className="btn btn-secondary" disabled={busy === 'url' || !url.trim()}>
                      <Link2 size={16} aria-hidden="true" /> {busy === 'url' ? 'Fetching' : 'Fetch'}
                    </button>
                  </div>
                </form>
                <details className="paste-box">
                  <summary>Paste feed text instead</summary>
                  <label htmlFor="feed-paste" className="visually-hidden">Paste XML, JSON or CSV</label>
                  <textarea
                    id="feed-paste"
                    rows={6}
                    value={paste}
                    onChange={(e) => setPaste(e.target.value)}
                    placeholder="<products><product><id>SKU-1</id>..."
                  />
                  <button type="button" className="btn btn-secondary" onClick={addFromPaste} disabled={!paste.trim()}>
                    Save pasted snapshot
                  </button>
                </details>
              </div>

              <div className="panel">
                <h3><GitCompare size={18} aria-hidden="true" /> 2. Compare two snapshots</h3>
                {snapshots.length === 0 ? (
                  <div className="empty">
                    <p>No snapshots in this browser yet.</p>
                    <p>Capture one feed now, come back in a few days, capture it again. Or run the demo to see a finished reading.</p>
                    <button type="button" className="btn btn-primary" onClick={runDemo} disabled={busy === 'demo'}>
                      <Play size={16} aria-hidden="true" /> Run the demo
                    </button>
                  </div>
                ) : (
                  <>
                    <ul className="snapshot-list">
                      {snapshots.map((s) => (
                        <li key={s.id}>
                          <div>
                            <strong>{s.source}</strong>
                            <span>{s.date} · {s.totalProducts} products</span>
                          </div>
                          <div className="snapshot-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Download snapshot ${s.source} ${s.date} as JSON`}
                              onClick={() => download(`snapshot-${s.source.replace(/[^\w-]+/g, '-')}-${s.timestamp.slice(0, 10)}.json`, JSON.stringify(s, null, 2), 'application/json')}
                            >
                              <Download size={16} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-btn"
                              aria-label={`Delete snapshot ${s.source} ${s.date}`}
                              onClick={() => setSnapshots((prev) => prev.filter((x) => x.id !== s.id))}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="pickers">
                      <div>
                        <label htmlFor="pick-old">Older</label>
                        <select id="pick-old" value={pickOld} onChange={(e) => setPickOld(e.target.value)}>
                          <option value="">Choose</option>
                          {snapshots.map((s) => <option key={s.id} value={s.id}>{s.source} · {s.date}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="pick-new">Newer</label>
                        <select id="pick-new" value={pickNew} onChange={(e) => setPickNew(e.target.value)}>
                          <option value="">Choose</option>
                          {snapshots.map((s) => <option key={s.id} value={s.id}>{s.source} · {s.date}</option>)}
                        </select>
                      </div>
                    </div>
                    <button type="button" className="btn btn-primary btn-wide" onClick={comparePicked} disabled={!pickOld || !pickNew}>
                      Compare snapshots
                    </button>
                  </>
                )}
              </div>
            </div>
          </section>

          {comparison && (
            <section ref={resultsRef} className="results" aria-labelledby="results-title">
              <div className="section-head">
                <h2 id="results-title">The reading</h2>
                <p>
                  {comparison.oldSnapshot.source} ({comparison.oldSnapshot.date}) against{' '}
                  {comparison.newSnapshot.source} ({comparison.newSnapshot.date}),{' '}
                  {comparison.days.toFixed(comparison.days < 2 ? 1 : 0)} days apart.
                </p>
              </div>

              <div className="kpis" role="list">
                <div role="listitem"><span>Units moved</span><strong>{comparison.summary.unitsSold}</strong></div>
                <div role="listitem"><span>Hot or sold out</span><strong>{comparison.summary.hot}</strong></div>
                <div role="listitem"><span>Under 14 days of cover</span><strong>{comparison.summary.coverRisk}</strong></div>
                <div role="listitem"><span>Price drops</span><strong>{comparison.summary.priceDrops}</strong></div>
                <div role="listitem"><span>New in feed</span><strong>{comparison.summary.newProducts}</strong></div>
                <div role="listitem"><span>Left the feed</span><strong>{comparison.summary.gone}</strong></div>
              </div>

              {topMovers.length > 0 && (
                <div className="panel movers">
                  <h3><Flame size={18} aria-hidden="true" /> Fastest stock drain</h3>
                  <ul>
                    {topMovers.map((r) => (
                      <li key={r.sku}>
                        <div className="mover-head">
                          <span>{r.name}</span>
                          <strong>{r.velocity.toFixed(1)} / day</strong>
                        </div>
                        <div className="bar" role="img" aria-label={`${r.name} drains at ${r.velocity.toFixed(1)} units per day`}>
                          <span style={{ width: `${Math.max(4, (r.velocity / maxVelocity) * 100)}%` }} />
                        </div>
                        <p>
                          {r.oldQuantity} → {r.quantity} in stock
                          {r.daysCover != null && r.quantity > 0 ? ` · about ${r.daysCover.toFixed(0)} days of cover` : ''}
                          {r.status === 'sold-out' ? ' · sold out' : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="panel table-panel">
                <div className="table-tools">
                  <div className="search">
                    <Search size={16} aria-hidden="true" />
                    <label htmlFor="row-search" className="visually-hidden">Search products</label>
                    <input id="row-search" type="search" placeholder="Search name or SKU" value={query} onChange={(e) => setQuery(e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="row-filter" className="visually-hidden">Filter by signal</label>
                    <select id="row-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
                      <option value="all">All signals</option>
                      {Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="row-sort" className="visually-hidden">Sort by</label>
                    <select id="row-sort" value={sortKey} onChange={(e) => setSortKey(e.target.value)}>
                      <option value="score">Strongest signal</option>
                      <option value="velocity">Units per day</option>
                      <option value="sold">Units moved</option>
                      <option value="sellThrough">Sell through</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      download(`b2bdata-reading-${new Date().toISOString().slice(0, 10)}.csv`, rowsToCsv(rows), 'text/csv');
                      if (consent === 'accepted') analytics.trackCsvExport(rows.length);
                    }}
                  >
                    <Download size={16} aria-hidden="true" /> CSV
                  </button>
                </div>
                <div className="table-wrap">
                  <table>
                    <caption className="visually-hidden">Product changes between the two snapshots, strongest signal first</caption>
                    <thead>
                      <tr>
                        <th scope="col">Product</th>
                        <th scope="col">Signal</th>
                        <th scope="col">Stock</th>
                        <th scope="col"><ArrowUpDown size={13} aria-hidden="true" /> Per day</th>
                        <th scope="col">Cover</th>
                        <th scope="col">Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={`${r.sku}-${r.status}`}>
                          <td>
                            <strong>{r.name}</strong>
                            <span className="sku">{r.sku}</span>
                          </td>
                          <td><span className={`badge badge-${r.status}`}>{STATUS[r.status]}</span></td>
                          <td>{r.oldQuantity ?? '-'} → {r.quantity}</td>
                          <td>{r.velocity ? r.velocity.toFixed(2) : '-'}</td>
                          <td>{r.daysCover == null ? '-' : r.quantity === 0 ? 'out' : `${r.daysCover.toFixed(0)} days`}</td>
                          <td>
                            {eur(r.price)}
                            {r.priceDelta !== 0 && (
                              <span className={r.priceDelta < 0 ? 'down' : 'up'}>
                                {' '}{r.priceDelta < 0 ? '▼' : '▲'} {Math.abs(r.priceDeltaPct).toFixed(1)}%
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                      {rows.length === 0 && (
                        <tr><td colSpan={6} className="no-rows">No products match this view.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="table-note">
                  Showing {rows.length} of {comparison.rows.length} products. Velocity is units drained per day
                  between the snapshots. Cover is how long current stock lasts at that pace. Restocks can hide
                  sales, so treat a flat line as no signal, not proof of no demand.
                </p>
              </div>
            </section>
          )}

          <section id="mechanism" className="mechanism" aria-labelledby="mechanism-title">
            <div className="section-head">
              <h2 id="mechanism-title">Why the mechanism works</h2>
            </div>
            <div className="mechanism-grid">
              <article>
                <span className="step">01</span>
                <h3>Stock is a public trace of private sales</h3>
                <p>Every unit a supplier sells leaves the feed. You never see the order, but you see the shelf get thinner.</p>
              </article>
              <article>
                <span className="step">02</span>
                <h3>Velocity beats volume</h3>
                <p>A product going 35 to 9 in a week matters more than one sitting at 400. Rate and days of cover turn raw counts into a decision.</p>
              </article>
              <article>
                <span className="step">03</span>
                <h3>Price context separates signal from noise</h3>
                <p>Drain at a steady price reads as demand. Drain right after a price cut may just be the discount working. The reading shows both.</p>
              </article>
              <article>
                <span className="step">04</span>
                <h3>Your data stays yours</h3>
                <p>Parsing and diffing happen in this tab. Snapshots live in your browser or in JSON files you download. No account, no upload of your catalogue.</p>
              </article>
            </div>
            <p className="mechanism-note">
              <Sparkles size={16} aria-hidden="true" /> Works with the feeds you already have. Common field names for id, title,
              price and stock are detected on their own, in XML, JSON or CSV, including availability written as text.
            </p>
          </section>

          <section id="faq" className="faq" aria-labelledby="faq-title">
            <div className="section-head"><h2 id="faq-title">Questions people ask</h2></div>
            <details>
              <summary>How often should I take a snapshot?</summary>
              <p>Weekly is a good rhythm for most catalogues. Fast moving seasonal goods reward a shorter gap. The velocity math uses the real time between snapshots, so irregular gaps still read correctly.</p>
            </details>
            <details>
              <summary>What if the supplier restocks between snapshots?</summary>
              <p>Then drain is understated, because new stock refills the shelf. A restock shows up as a stock increase. Shorter gaps make this less likely and the signal cleaner.</p>
            </details>
            <details>
              <summary>Does my feed leave my computer?</summary>
              <p>Files and pasted text are parsed locally. A feed URL is fetched through a small proxy so the browser is allowed to read it, and the content comes straight back to your tab.</p>
            </details>
            <details>
              <summary>Which fields does the feed need?</summary>
              <p>A product code, a name, a price and a stock figure. Names like sku, title, sale_price and quantity are recognised, along with common variants and text availability such as in stock.</p>
            </details>
          </section>
        </main>

        <footer>
          <p>b2bdata. Snapshot diffing for supplier feeds, built by <a href="https://github.com/Giotros" target="_blank" rel="noreferrer">Giotros</a>.</p>
          <nav aria-label="Legal">
            <Link to="/terms">Terms</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/cookies">Cookies</Link>
          </nav>
        </footer>

        {!consent && (
          <div className="consent" role="region" aria-label="Cookie consent">
            <p>Optional anonymous usage counts help improve the tool. Your feeds are never part of it.</p>
            <div>
              <button type="button" className="btn btn-primary" onClick={() => chooseConsent(true)}>Accept</button>
              <button type="button" className="btn btn-ghost" onClick={() => chooseConsent(false)}>Decline</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
