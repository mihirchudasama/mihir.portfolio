# Mihir Chudasama

My portfolio website: corporate finance, M&A, equity research and valuation, with the financial tools I built.

- `index.html`: home. `about.html`, `experience.html`: who I am and what I have done
- `work.html`, `research.html`: case studies and research
- `fund.html`: Alpha Strike Fund, my simulated portfolio
- `tools.html`, `dcf.html`: the tools, and a guided DCF model
- `research-desk/`: Equity Research Desk. It runs in the browser: uploaded reports stay on your computer, and the figures it reads are kept only in that browser until you remove them
- `research-desk/tests/`: 80 tests of the valuation engine. Run them with `node --test research-desk/tests/dcf.test.js`
- `style.css`, `site.js`, `fund.js`, `live.js`: the look and the working parts. `images/`: photos, and pages made by the tools
- `prices.json`, `scripts/`, `.github/`: daily share prices. The page shows them once a newer price arrives

Blue Dart Express is valued at its 31 March 2026 year end, then carried to the date of the share price, 28 December 2026, at the cost of equity. The risk-free rate is the Indian 10-year bond yield at the close of 2026, 7.30%.

Alpha Strike Fund is a simulated portfolio. The valuations are model output on stated assumptions. Nothing here is investment advice.
