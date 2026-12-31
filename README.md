# Mihir Chudasama

My portfolio website, with Equity Research Desk, an application I built that turns annual reports into an Excel model, a PDF report and a PowerPoint deck.

- `index.html`: home
- `fund.html`: Alpha Strike Fund, my simulated portfolio
- `dcf.html`: a guided DCF model
- `work.html`, `research.html`, `about.html`: case studies, research and my story
- `style.css`, `site.js`, `fund.js`: the look and the working parts of those pages
- `images/`: photos, and pages made by the application
- `research-desk/`: the application. It runs in the browser: uploaded reports stay on your computer, and the figures it reads are kept only in that browser until you remove them.
- `research-desk/tests/`: 80 tests of the valuation engine. Run them with `node --test research-desk/tests/dcf.test.js`.

Blue Dart Express is valued at its 31 March 2026 year end, then carried to the date of the share price, 28 December 2026, at the cost of equity. The risk-free rate is the Indian 10-year bond yield at the close of 2026, 7.30%.

Alpha Strike Fund is a simulated portfolio. The valuations are model output on stated assumptions. Nothing here is investment advice.
