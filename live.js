/* Blue Dart's latest price from prices.json. Display only: no valuation uses it. */
fetch('prices.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((all) => {
  const p = all && all['Blue Dart Express'], el = document.getElementById('bdprice');
  if (!el || !p || !(p.price > 0) || !/^\d{4}-\d\d-\d\d$/.test(p.date)) return;
  el.textContent = '₹' + p.price.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' on ' + new Date(p.date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}).catch(() => {});
