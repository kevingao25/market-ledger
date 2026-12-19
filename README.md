# Market Ledger

[Open the live dashboard](https://market-ledger-spx.netlify.app/)

Compare US stock valuations with 10, 20 or 30 years of quarterly observations. The dashboard works in English and Simplified Chinese. Each of the five indicators has an interactive chart and implied S&P 500 levels at the 5th, 50th and 95th percentiles.

## Reading the dashboard

The indicators follow [Charles Schwab’s overview](https://www.schwab.com/learn/story/are-stocks-overvalued-5-indicators-to-watch). The composite and implied index levels are calculated here.

| Indicator | Calculation |
| --- | --- |
| Shiller CAPE | Price divided by average real earnings over ten years |
| Buffett Indicator | US public equity market cap divided by nominal GDP |
| Rule of 20 | Trailing P/E plus annual CPI inflation in percentage points |
| Tobin’s Q | Nonfinancial corporate equity value plus liabilities, divided by assets |
| Fed Model | Forward earnings yield less the 10-year Treasury yield, ranked in reverse |

The headline percentile is the median of five historical ranks. Each implied level is the median of the corresponding five index levels. The scenario calculator holds earnings, inflation, yields, GDP, assets and liabilities fixed, and scales market capitalization with the S&P 500. Percentile thresholds describe historical valuations and do not predict the probability of a decline.

## Run and deploy

Use Node.js 22 or newer and install dependencies with `npm ci`. Run `npm test` for offline checks or `netlify dev` with the Netlify CLI to serve the dashboard and its data routes together. The offline tests use fixtures for the remote sources.

Netlify reads `netlify.toml`, runs `npm run build`, publishes `public/` and deploys the function in `netlify/functions/`. Verify both `/api/market` and `/api/fundamentals` after deployment. A static server alone can display the saved snapshot.

## Sources and refresh

The active page checks for price updates every minute and fundamentals hourly. Partial responses trigger another fundamentals check after 15 minutes. Quotes render independently of these checks. Each input retains its last valid date. The Methods panel lists sources and timestamps.

- Quotes use Yahoo Finance with a FRED closing-price fallback. The optional Massive feed requires an entitled I:SPX subscription. Keep `MASSIVE_API_KEY` in the server environment. Only recent open-session quotes explicitly identified as real time receive a live label.
- The Federal Reserve supplies balance sheets and market capitalization from [S11.1.b](https://www.federalreserve.gov/releases/z1/current/html/S11_1_b.htm) and [F51.1.s](https://www.federalreserve.gov/releases/z1/current/html/F51_1_s.htm) in billions of dollars. FRED supplies GDP, rates, CPI, daily closes and fallback quarterly series through its tables and CSV files. GuruFocus, YCharts and StreetStats supply earnings inputs on a best-effort basis. When available, Testfolio multiples are paired with same-day index closes to estimate real and trailing earnings. The FactSet Earnings Insight weekly forward P/E uses the previous trading close. An asterisk identifies these estimates. If a source is missing or older than the saved value, the dashboard keeps its dated value. Provider changes and rate limits may delay updates.
- The included price snapshot is dated December 18, 2026. Historical reference data cover 1996 Q4 through 2026 Q3. The final field of each history row is the negative earnings yield spread. When adding a quarter, update the sample labels and regression tests alongside the reference data.

For research use. Source data remain subject to their providers’ terms.
