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

## Methodology

The headline asks how unusual current valuations are **after conditioning on economic fundamentals**. The five individual chart ranks are unadjusted. An expensive raw multiple can be close to its conditional historical norm. This is an independent Market Ledger model, with no endorsement by Schwab or the data providers.

### Reference data

[The frozen panel](public/reference.js) contains 147 observations from 1990 Q1 to 2026 Q3. The first 27 initialize the models. The next 120 provide the reference errors. US nonfinancial business flows and stocks start in 1984 Q1 to support lagged calculations. Each driver uses the quarter before the valuation observation, except the real rate, which uses the observation quarter’s final month.

| Input | Definition |
| --- | --- |
| 10-year real rate | [Cleveland Fed estimate](https://fred.stlouisfed.org/series/REAINTRATREARAT10Y), in percentage points |
| Operating surplus share | Three years of net operating surplus divided by gross value added |
| Operating return proxy | Three-year average annual net operating surplus less current taxes, divided by mean nonfinancial assets across the 13 boundary dates |
| Real operating growth | Five-year annualized change in four-quarter net operating surplus deflated by quarter-end CPI |
| IP share | Intellectual property products at replacement cost divided by nonfinancial assets |

The last four series use the Fed’s [nonfinancial corporate accounts](https://www.federalreserve.gov/releases/z1/current/html/S11_1_i_q.htm) and [balance sheets](https://www.federalreserve.gov/releases/z1/current/html/S11_1_b.htm). The operating return is a macro proxy for capital efficiency. IP products cover part of intangible investment. No AI premium is imposed.

Historical inputs include [CAPE](https://testfol.io/charts/shiller-pe/table/by-month), [trailing P/E](https://testfol.io/charts/s-p-500-pe-ratio/table/by-month), [CPI](https://fred.stlouisfed.org/series/CPIAUCNS), [GDP](https://fred.stlouisfed.org/series/GDP), [Treasury yields](https://fred.stlouisfed.org/series/DGS10), [forward P/E from Fed Figure 1.4](https://www.federalreserve.gov/publications/2026-november-financial-stability-report-accessibility-tables.htm) and the [Fed Z.1 release](https://www.federalreserve.gov/releases/z1/). The two trailing multiples use quarter-end monthly means. Forward earnings estimates can differ between the historical and live providers.

### Algorithm

1. Orient all measures so higher means more expensive. Use logs for CAPE, market cap/GDP and Q, asinh(x/20) for the Rule of 20, and the negative forward yield spread in percentage points. The asinh transformation dampens extreme P/E readings when earnings collapse.
2. At each quarter fit five ridge regressions on the expanding prior history. Normalize with training medians and 1.4826 times median absolute deviations. Clip training variables and new predictors at ±3 robust units. New valuation readings remain uncapped. The objective is mean squared error plus λ times squared slope norm, with an unpenalized intercept.
3. Annually select a common λ from 16, 4, 1, 0.25, 0.0625 and 0.015625. Inner validation starts after 15 observations and uses consecutive four-quarter blocks. Pick the largest penalty within one block standard error of the minimum mean absolute standardized error. This is a regularization heuristic for serially dependent data.
4. Compute each quarter’s five prediction errors in transformed units. Use a common median and MAD scale per series across the 120 reference errors. Minimize wᵀRw with weights summing to one and bounded between zero and 35%. R is the correlation matrix of clipped standardized errors shrunk 50% toward identity. The shrinkage and cap are design choices. Apply the same weights to all reference errors and today’s errors. These weights reduce overlap and do not imply predictive importance.
5. Rank the weighted error against the last 40, 80 or 120 weighted errors. Use linear interpolation over ascending positions 0 through N−1 and midranks for ties. The history selector changes the comparison set only. Solve the composite score equation by bisection at the interpolated 5th, 50th and 95th score quantiles, holding all non-price inputs constant.

### Validation and limits

The December 18, 2026 fixture at 7,301.33 produces a 30-year rank of 44.25, above 53 of 120 observations. The old median of raw ranks was 89.2 and measured a different quantity. The new result is sensitive to the comparison period (20 years 38.81, 10 years 6.82) and model choice. In this panel the standardized mean absolute forecast error across the five transformed readings was 0.727 versus 1.119 for an intercept-only benchmark. Lower error here measures fit to the indicators. It cannot establish a fair value, predict a crash or validate a return forecast.

The historical forecast errors use only earlier rows for fitting. Source releases contain revisions and the calibration scale and weights use the entire reference sample. This is a retrospective descriptive ranking. A historical trading simulation would require contemporaneous data vintages, publication lags and weights. A 10-year window has only about two observations per 5% tail.

Run `npm test` for monotonicity, inversion, data, language, scenario and future-row perturbation checks. To reproduce the result independently with NumPy and SciPy, run `python3 scripts/audit.py`. To rebuild the reference panel, run `python3 scripts/reference.py /tmp/ledger-inputs /tmp/reference.js`. Compare it with the committed version before updating. A later download can reflect revisions. The committed calibration is fixed through 2026 Q3 and must be explicitly refreshed. Live economic inputs can update independently.

## Run and deploy

Use Node.js 22 or newer and install dependencies with `npm ci`. Run `npm test` for offline checks or `netlify dev` with the Netlify CLI to serve the dashboard and its data routes together. The offline tests use fixtures for the remote sources.

Netlify reads `netlify.toml`, runs `npm run build`, publishes `public/` and deploys the function in `netlify/functions/`. Verify both `/api/market` and `/api/fundamentals` after deployment. A static server alone can display the saved snapshot.

## Sources and refresh

The active page checks for price updates every minute and fundamentals hourly. Partial responses trigger another fundamentals check after 15 minutes. Quotes render independently of these checks. Each input retains its last valid date. The Methods panel lists sources and timestamps.

- Quotes use Yahoo Finance with a FRED closing-price fallback. The optional Massive feed requires an entitled I:SPX subscription. Keep `MASSIVE_API_KEY` in the server environment. Only recent open-session quotes explicitly identified as real time receive a live label.
- The Federal Reserve supplies balance sheets and market capitalization from [S11.1.b](https://www.federalreserve.gov/releases/z1/current/html/S11_1_b.htm) and [F51.1.s](https://www.federalreserve.gov/releases/z1/current/html/F51_1_s.htm) in billions of dollars. FRED supplies GDP, rates, CPI, daily closes and fallback quarterly series through its tables and CSV files. GuruFocus, YCharts and StreetStats supply earnings inputs on a best-effort basis. When available, Testfolio multiples are paired with same-day index closes to estimate real and trailing earnings. The FactSet Earnings Insight weekly forward P/E uses the previous trading close. An asterisk identifies these estimates. If a source is missing or older than the saved value, the dashboard keeps its dated value. Provider changes and rate limits may delay updates.
- The included price snapshot is dated December 18, 2026. The 30-year comparison covers 1996 Q4 through 2026 Q3. The final field of each history row is the negative earnings yield spread. When adding a quarter, update the sample labels and regression tests alongside the reference data.

For research use. Source data remain subject to their providers’ terms.
