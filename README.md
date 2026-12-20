# Market Ledger

[Open the live dashboard](https://market-ledger-spx.netlify.app/)

Five US valuation indicators with quarterly charts, 10/20/30-year percentiles and implied S&P 500 levels. Available in English and Simplified Chinese.

## Reading the dashboard

The indicators follow [Charles Schwab’s overview](https://www.schwab.com/learn/story/are-stocks-overvalued-5-indicators-to-watch).

| Indicator | Calculation |
| --- | --- |
| Shiller CAPE | Price divided by average real earnings over ten years |
| Buffett Indicator | US public equity market cap divided by nominal GDP |
| Rule of 20 | Trailing P/E plus annual CPI inflation in percentage points |
| Tobin’s Q | Nonfinancial corporate equity value plus liabilities, divided by assets |
| Fed Model | Forward earnings yield less the 10-year Treasury yield, ranked in reverse |

## Methodology

Each reading is ranked independently by linear interpolation over sorted quarterly observations. Ties receive their average rank. A higher percentile means a higher valuation. P5, P50 and P95 show the S&P 500 levels implied by each percentile with other inputs held fixed. Market cap and corporate equity move proportionally with the index.

The reference sample covers 1996 Q4 through 2026 Q3. Live quotes and fundamentals update separately. Rebuild the sample with `python3 scripts/reference.py /tmp/ledger-inputs /tmp/reference.js` and review it before replacing the published file.

Historical inputs include [CAPE](https://testfol.io/charts/shiller-pe/table/by-month), [trailing P/E](https://testfol.io/charts/s-p-500-pe-ratio/table/by-month), [CPI](https://fred.stlouisfed.org/series/CPIAUCNS), [GDP](https://fred.stlouisfed.org/series/GDP), [Treasury yields](https://fred.stlouisfed.org/series/DGS10), [forward P/E from Fed Figure 1.4](https://www.federalreserve.gov/publications/2026-november-financial-stability-report-accessibility-tables.htm) and the [Fed Z.1 release](https://www.federalreserve.gov/releases/z1/).

## Run and deploy

Use Node.js 22 or newer and install dependencies with `npm ci`. Run `npm test` for offline checks or `netlify dev` with the Netlify CLI to serve the dashboard and its data routes together. The offline tests use fixtures for the remote sources.

Netlify reads `netlify.toml`, runs `npm run build`, publishes `public/` and deploys the function in `netlify/functions/`. Verify both `/api/market` and `/api/fundamentals` after deployment. A static server alone can display the saved snapshot.

## Sources and refresh

The active page checks for price updates every minute and fundamentals hourly. Partial responses trigger another fundamentals check after 15 minutes. Quotes render independently of these checks. Each input retains its last valid date. The Methods panel lists sources and timestamps.

- Quotes use Yahoo Finance with a FRED closing-price fallback. The optional Massive feed requires an entitled I:SPX subscription. Keep `MASSIVE_API_KEY` in the server environment. Only recent open-session quotes explicitly identified as real time receive a live label.
- The Federal Reserve supplies balance sheets and market capitalization from [S11.1.b](https://www.federalreserve.gov/releases/z1/current/html/S11_1_b.htm) and [F51.1.s](https://www.federalreserve.gov/releases/z1/current/html/F51_1_s.htm) in billions of dollars. FRED supplies GDP, rates, CPI, daily closes and fallback quarterly series through its tables and CSV files. GuruFocus, YCharts and StreetStats supply earnings inputs on a best-effort basis. When available, Testfolio multiples are paired with same-day index closes to estimate real and trailing earnings. The FactSet Earnings Insight weekly forward P/E uses the previous trading close. An asterisk identifies these estimates. If a source is missing or older than the saved value, the dashboard keeps its dated value. Provider changes and rate limits may delay updates.
- The included price snapshot is dated December 18, 2026. The 30-year comparison covers 1996 Q4 through 2026 Q3. The final field of each history row is the negative earnings yield spread. When adding a quarter, update the sample labels and regression tests alongside the reference data.

For research use. Source data remain subject to their providers’ terms.
