// Snapshot diffing engine. Pure functions, no DOM, no network.
// The idea: a supplier feed is a photograph of stock. Two photographs,
// taken days apart, show what moved. Stock that drains at a steady price
// is demand you can read without ever seeing a sales report.

const ID_FIELDS = ['id', 'sku', 'mpn', 'g:id', 'product_id', 'item_id', 'uniqueid', 'productid', 'code', 'barcode', 'ean', 'isbn'];
const NAME_FIELDS = ['title', 'name', 'g:title', 'product_name', 'productname', 'item_name', 'product_title', 'description'];
const PRICE_FIELDS = ['sale_price', 'price', 'g:price', 'product_price', 'finalprice', 'price_with_vat', 'baseprice', 'cost', 'price_without_vat'];
const QTY_FIELDS = ['quantity', 'stock', 'qty', 'stock_quantity', 'in_stock', 'instock', 'available', 'availability', 'g:availability', 'stock_status'];

export function parsePrice(raw) {
  if (raw == null) return 0;
  if (typeof raw === 'number') return raw;
  let text = String(raw).trim().replace(/[^\d.,-]/g, '');
  if (!text) return 0;
  // European format 1.234,56 and plain 1234.56 both occur in supplier feeds.
  if (text.includes(',') && text.includes('.')) {
    text = text.lastIndexOf(',') > text.lastIndexOf('.')
      ? text.replace(/\./g, '').replace(',', '.')
      : text.replace(/,/g, '');
  } else if (text.includes(',')) {
    text = text.replace(',', '.');
  }
  const value = parseFloat(text);
  return Number.isFinite(value) ? value : 0;
}

export function parseQuantity(raw) {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') return raw;
  const text = String(raw).trim().toLowerCase();
  if (['y', 'yes', 'true', 'in stock', 'in-stock', 'instock', 'available'].includes(text)) return 999;
  if (['n', 'no', 'false', 'out of stock', 'out-of-stock', 'outofstock', 'unavailable'].includes(text)) return 0;
  const match = text.match(/-?\d+/);
  return match ? parseInt(match[0], 10) : null;
}

function pick(record, fields) {
  const lower = {};
  for (const [key, value] of Object.entries(record)) lower[key.toLowerCase()] = value;
  for (const field of fields) {
    if (lower[field] != null && String(lower[field]).trim() !== '') return lower[field];
  }
  return null;
}

export function normalizeProducts(records) {
  const seen = new Map();
  for (const record of records) {
    const sku = pick(record, ID_FIELDS);
    if (sku == null) continue;
    const qty = parseQuantity(pick(record, QTY_FIELDS));
    seen.set(String(sku).trim(), {
      sku: String(sku).trim(),
      name: String(pick(record, NAME_FIELDS) || 'Unnamed product').trim(),
      price: parsePrice(pick(record, PRICE_FIELDS)),
      quantity: qty == null ? 999 : qty,
      quantityKnown: qty != null && qty !== 999,
    });
  }
  return [...seen.values()];
}

function decodeEntities(text) {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&')
    .trim();
}

export function parseXmlFeed(xml) {
  const clean = xml.replace(/^\uFEFF/, '');
  if (/^\s*<!doctype html/i.test(clean) || /<html[\s>]/i.test(clean.slice(0, 500))) {
    throw new Error('That URL returned a web page, not a feed. Download the feed file and upload it instead.');
  }
  const itemNames = ['product', 'item', 'entry', 'offer', 'listing', 'record'];
  let blocks = [];
  let itemElement = null;
  for (const name of itemNames) {
    const pattern = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi');
    blocks = [...clean.matchAll(pattern)].map((m) => m[1]);
    if (blocks.length) { itemElement = name; break; }
  }
  if (!blocks.length) {
    throw new Error('No product items found. The feed should repeat one element per product, such as product or item.');
  }
  const records = blocks.map((block) => {
    const record = {};
    const childPattern = /<([a-zA-Z0-9_:-]+)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g;
    for (const match of block.matchAll(childPattern)) {
      const [, tag, value] = match;
      if (!(tag.toLowerCase() in record) && !value.includes('<')) {
        record[tag.toLowerCase()] = decodeEntities(value);
      }
    }
    return record;
  });
  return { products: normalizeProducts(records), itemElement };
}

export function parseCsvFeed(csv) {
  const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) throw new Error('The CSV needs a header row and at least one product row.');
  const delimiter = [';', '\t', ','].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
  const splitRow = (line) => {
    const cells = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { cell += '"'; i += 1; } else quoted = !quoted;
      } else if (ch === delimiter && !quoted) { cells.push(cell); cell = ''; } else cell += ch;
    }
    cells.push(cell);
    return cells.map((c) => c.trim());
  };
  const headers = splitRow(lines[0]).map((h) => h.toLowerCase());
  const records = lines.slice(1).map((line) => {
    const cells = splitRow(line);
    return Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? '']));
  });
  return { products: normalizeProducts(records), itemElement: 'csv row' };
}

export function parseJsonFeed(json) {
  const data = JSON.parse(json);
  const records = Array.isArray(data) ? data : data.products || data.items || data.data;
  if (!Array.isArray(records)) throw new Error('The JSON should be a list of products, or an object with a products list.');
  return { products: normalizeProducts(records), itemElement: 'json record' };
}

export function parseFeed(text, hint = '') {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('Nothing to parse yet. Add a feed file, a URL, or paste the feed.');
  let result;
  if (trimmed.startsWith('<')) result = parseXmlFeed(trimmed);
  else if (trimmed.startsWith('{') || trimmed.startsWith('[')) result = parseJsonFeed(trimmed);
  else if (hint.toLowerCase().endsWith('.csv') || trimmed.includes(',') || trimmed.includes(';')) result = parseCsvFeed(trimmed);
  else throw new Error('Unrecognised format. XML, JSON and CSV feeds are supported.');
  if (!result.products.length) {
    throw new Error('No products with an id or SKU were found. Check that the feed carries product codes.');
  }
  return result;
}

export function makeSnapshot(products, source, timestamp = new Date().toISOString()) {
  return {
    id: `${Date.parse(timestamp) || Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp,
    date: new Date(timestamp).toLocaleDateString('en-GB'),
    source,
    products,
    totalProducts: products.length,
  };
}

export function compareSnapshots(oldSnap, newSnap) {
  const oldMap = new Map(oldSnap.products.map((p) => [p.sku, p]));
  const newMap = new Map(newSnap.products.map((p) => [p.sku, p]));
  const ms = Date.parse(newSnap.timestamp) - Date.parse(oldSnap.timestamp);
  const days = Number.isFinite(ms) && ms > 0 ? Math.max(ms / 86400000, 1 / 24) : 7;
  const rows = [];

  for (const [sku, next] of newMap) {
    const prev = oldMap.get(sku);
    if (!prev) {
      rows.push({ sku, name: next.name, status: 'new', price: next.price, oldPrice: null, priceDelta: 0, priceDeltaPct: 0, quantity: next.quantity, oldQuantity: null, sold: 0, velocity: 0, sellThrough: 0, daysCover: null, score: 1 });
      continue;
    }
    const sold = Math.max(prev.quantity - next.quantity, 0);
    const restocked = Math.max(next.quantity - prev.quantity, 0);
    const velocity = sold / days;
    const sellThrough = prev.quantity > 0 && prev.quantity !== 999 ? sold / prev.quantity : 0;
    const daysCover = velocity > 0 ? next.quantity / velocity : null;
    const priceDelta = next.price - prev.price;
    const priceDeltaPct = prev.price > 0 ? (priceDelta / prev.price) * 100 : 0;
    let status = 'steady';
    if (next.quantity === 0 && prev.quantity > 0) status = 'sold-out';
    else if (sold > 0 && daysCover != null && daysCover <= 14) status = 'hot';
    else if (sold > 0) status = 'selling';
    else if (restocked > 0) status = 'restocked';
    else if (priceDelta < 0) status = 'price-drop';
    else if (priceDelta > 0) status = 'price-rise';
    // Score favours fast drain, thin cover and a price that held.
    const score = velocity * 10 + sellThrough * 50 + (daysCover != null && daysCover <= 14 ? 20 : 0) + (status === 'sold-out' ? 15 : 0);
    rows.push({
      sku, name: next.name, status,
      price: next.price, oldPrice: prev.price, priceDelta, priceDeltaPct,
      quantity: next.quantity, oldQuantity: prev.quantity,
      sold, restocked, velocity, sellThrough, daysCover, score,
    });
  }
  for (const [sku, prev] of oldMap) {
    if (!newMap.has(sku)) {
      rows.push({ sku, name: prev.name, status: 'gone', price: prev.price, oldPrice: prev.price, priceDelta: 0, priceDeltaPct: 0, quantity: 0, oldQuantity: prev.quantity, sold: 0, velocity: 0, sellThrough: 0, daysCover: null, score: 2 });
    }
  }
  rows.sort((a, b) => b.score - a.score);
  const changed = rows.filter((r) => r.status !== 'steady');
  return {
    oldSnapshot: oldSnap,
    newSnapshot: newSnap,
    days,
    rows,
    summary: {
      totalChanges: changed.length,
      hot: rows.filter((r) => r.status === 'hot' || r.status === 'sold-out').length,
      unitsSold: rows.reduce((sum, r) => sum + (r.sold || 0), 0),
      priceDrops: rows.filter((r) => r.priceDelta < 0).length,
      priceRises: rows.filter((r) => r.priceDelta > 0).length,
      newProducts: rows.filter((r) => r.status === 'new').length,
      gone: rows.filter((r) => r.status === 'gone').length,
      coverRisk: rows.filter((r) => r.daysCover != null && r.daysCover <= 14 && r.quantity > 0).length,
    },
  };
}

export function rowsToCsv(rows) {
  const headers = ['SKU', 'Product', 'Signal', 'Old price', 'New price', 'Price change %', 'Old stock', 'New stock', 'Units moved', 'Units per day', 'Sell through %', 'Days of cover'];
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((r) => [
    r.sku, r.name, r.status,
    r.oldPrice == null ? '' : r.oldPrice.toFixed(2), r.price.toFixed(2),
    r.priceDeltaPct ? r.priceDeltaPct.toFixed(1) : '0.0',
    r.oldQuantity ?? '', r.quantity, r.sold || 0,
    r.velocity ? r.velocity.toFixed(2) : '0.00',
    r.sellThrough ? (r.sellThrough * 100).toFixed(1) : '0.0',
    r.daysCover == null ? '' : r.daysCover.toFixed(1),
  ].map(escape).join(','));
  return [headers.map(escape).join(','), ...lines].join('\n');
}
