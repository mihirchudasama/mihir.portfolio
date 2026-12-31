// Fetches BSE closing prices from Alpha Vantage. The key comes from the environment and is never printed.
//   node scripts/update-prices.mjs          update prices.json
//   node scripts/update-prices.mjs check    confirm symbols, write scripts/symbol-check.md
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const KEY = process.env.ALPHAVANTAGE_KEY;
const WAIT = Number(process.env.WAIT_MS ?? 15000); // the free plan allows 25 calls a day, a few a minute
const MAX_MOVE = 0.2; // a bigger jump from the last good price is treated as wrong
const COMPANIES = JSON.parse(readFileSync('scripts/symbols.json', 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!KEY) { console.error('ALPHAVANTAGE_KEY is not set.'); process.exit(1); }

let calls = 0;
async function call(params) {
  if (calls++) await sleep(WAIT);
  const url = 'https://www.alphavantage.co/query?' + new URLSearchParams({ ...params, apikey: KEY });
  let data;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!res.ok) return { error: 'HTTP ' + res.status };
    data = await res.json();
  } catch (e) { return { error: 'request failed (' + e.name + ')' }; }
  // API messages can repeat the key, so they are never passed on
  if (data.Information || data.Note) return { error: 'API limit or key message' };
  if (data['Error Message']) return { error: 'API rejected the request' };
  return { data };
}

async function quote(symbol) {
  const { data, error } = await call({ function: 'GLOBAL_QUOTE', symbol });
  if (error) return { error };
  const q = data['Global Quote'] ?? {};
  const price = Number(q['05. price']), date = q['07. latest trading day'];
  if (!(price > 0) || !/^\d{4}-\d\d-\d\d$/.test(date ?? '')) return { error: 'no price returned' };
  return { price, date };
}

// why a new price cannot be trusted, or '' if it can
export function problem(next, last, today, accepted = false) {
  if (next.date > today) return 'date is in the future';
  if (next.date < last.date) return `date ${next.date} is older than ${last.date}`;
  const move = next.price / last.price - 1;
  if (!accepted && Math.abs(move) > MAX_MOVE) return `moved ${(move * 100).toFixed(1)}% from ${last.price}`;
  return '';
}

async function update() {
  if (!existsSync('scripts/confirmed.json')) { console.log('::warning::No symbols are confirmed yet. Run this workflow with the task "check" first.'); return; }
  const confirmed = JSON.parse(readFileSync('scripts/confirmed.json', 'utf8'));
  const old = existsSync('prices.json') ? JSON.parse(readFileSync('prices.json', 'utf8')) : {};
  const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10); // India date
  const accept = (process.env.ACCEPT ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const out = { ...old };
  let good = 0;
  for (const c of COMPANIES.filter((c) => confirmed[c.name] === c.symbol)) {
    const next = await quote(c.symbol);
    const why = next.error || problem(next, old[c.name] ?? c, today, accept.includes(c.name));
    if (why) { console.log(`::warning::${c.name}: kept the last good price, ${why}`); continue; }
    out[c.name] = { price: next.price, date: next.date };
    good++;
    console.log(`${c.name}: ${next.price} on ${next.date}`);
  }
  console.log(`${good} of ${Object.keys(confirmed).length} confirmed companies updated with ${calls} calls.`);
  if (!good) process.exit(1);
  writeFileSync('prices.json', JSON.stringify(out, null, 2) + '\n');
}

async function check() {
  const rows = [], confirmed = {};
  for (const c of COMPANIES) {
    const s = await call({ function: 'SYMBOL_SEARCH', keywords: c.search });
    const matches = s.data?.bestMatches ?? [];
    const bse = matches.filter((m) => m['1. symbol'].endsWith('.BSE')).map((m) => `${m['1. symbol']} (${m['2. name']})`);
    const listed = matches.some((m) => m['1. symbol'] === c.symbol);
    const q = await quote(c.symbol);
    const move = q.price ? ((q.price / c.price - 1) * 100).toFixed(1) + '%' : '';
    if (q.price && Math.abs(q.price / c.price - 1) <= MAX_MOVE) confirmed[c.name] = c.symbol;
    rows.push(`| ${c.name} | ${c.symbol} | ${listed ? 'yes' : 'no'} | ${q.error ?? q.price} | ${q.date ?? ''} | ${move} | ${s.error ?? (bse.join('; ') || 'none')} |`);
    console.log(rows.at(-1));
  }
  console.log(`${Object.keys(confirmed).length} of ${COMPANIES.length} symbols confirmed.`);
  if (!Object.keys(confirmed).length) process.exit(1); // keep any earlier list
  writeFileSync('scripts/confirmed.json', JSON.stringify(confirmed, null, 2) + '\n');
  writeFileSync('scripts/symbol-check.md', ['| Company | Symbol used | Found by search | Price | Date | Against site price | BSE search results |', '|---|---|---|---|---|---|---|', ...rows, ''].join('\n'));
}

if (process.argv[1]?.endsWith('update-prices.mjs')) await (process.argv[2] === 'check' ? check() : update());
