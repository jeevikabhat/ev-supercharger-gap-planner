# Supercharger Capacity Gap Planner

**Where is EV adoption outgrowing Tesla's fast-charging capacity, and where should the next stalls go?**

An interactive React dashboard that ranks U.S. counties by unmet fast-charging demand, plots them on a map against every DC fast charger in the country, and lets you ask questions in plain English. AI writes the SQL, which runs in your browser.

**Live demo:** https://supercharger-gap-planner.vercel.app · **Code:** https://github.com/jeevikabhat/ev-supercharger-gap-planner

![Dashboard](docs/dashboard.png)

## Why this problem

- The Supercharger network is busier than ever. Tesla's charging team reported average utilization of about **9-10 sessions per stall per day in 2026**, an all-time high. It has been handling peak-hour congestion with software (congestion fees, demand management) as well as new hardware.
- Non-Tesla EVs now use the network too, so where capacity goes matters more each quarter.

## What it does

1. **Pipeline** (`pipeline/`): Python + DuckDB joins DOE charging stations, state EV registrations and Census county data. It computes ports within 50 km of every county (haversine distance in SQL) and EVs per port.
2. **Dashboard** (`web/`): React + DuckDB-WASM. KPIs, a map, a priority-county table and trend charts. Three sliders (fast-charge sessions per EV per month, target sessions per stall per day, and how much a non-Tesla port counts toward supply) recompute the stall shortfall live.
3. **Ask the data**: type a question, Claude writes DuckDB SQL from the table schema, the SQL runs in the browser, a chart is picked automatically, and Claude adds a 2-sentence takeaway. The SQL is always shown. Without an API key, the example questions still work in demo mode.

## Run it

```bash
# 1. Data (sample works offline; --real downloads public data)
cd pipeline
pip install -r requirements.txt
python build_data.py              # or: NREL_API_KEY=... python build_data.py --real
pytest -q

# 2. Website
cd ../web
npm install
cp .env.example .env              # add ANTHROPIC_API_KEY for the AI panel (optional)
npm run dev                       # http://localhost:5173
```

**Real data:** get a free NREL API key (developer.nlr.gov/signup/). Download the Excel file from the AFDC "Electric Vehicle Registrations by State" page (afdc.energy.gov/data/10962) and save it unchanged as `pipeline/data/raw/ev_registrations.xlsx`. Census files download automatically. Details are in `pipeline/fetch_real.py`.

## Deploy (free)

1. Push to GitHub. In Vercel, **New Project**, import the repo and set **Root Directory = `web`**.
2. Add the environment variable `ANTHROPIC_API_KEY`, and set a monthly spend limit on the key in the Anthropic console.
3. Deploy. `web/api/ask.ts` becomes the serverless AI endpoint automatically.

## Challenges

- **The data sources moved.** NREL's API moved from developer.nrel.gov to developer.nlr.gov, and the AFDC EV registration data only comes as an Excel file with title rows above the table. The loader finds the header row and the data year itself, so the file can be saved unchanged.
- **Where is a county?** My first version measured from each county's geographic center. For large western counties that point is in empty land: Washoe County, NV (Reno) looked 90 km from the nearest Supercharger. Switching to the Census population center, where people actually live, brought it to 2 km.
- **Counting only Tesla's chargers overstated the gap.** Non-Tesla EVs can use other networks and Teslas can use NACS adapters, so ignoring competitors made the shortfall look nearly 6× bigger (1,092 vs 192 stalls). A slider now sets how much a non-Tesla port counts toward supply.
- **No county-level EV counts.** Public data gives EVs by state, so each county gets the state's EVs in proportion to its population. That likely overstates rural EVs and understates cities. With only one year of registrations, growth can't be computed yet.
- **Places with no Supercharger nearby.** 20 Alaska counties have none within the search area, so they get a placeholder distance (999 km) instead of a misleading number.
- **Free deployment.** Vercel's Edge runtime couldn't load a module the Anthropic SDK depends on, so the AI endpoint runs on the Node.js runtime. Without an API key, Ask the data runs in demo mode with pre-written SQL for the example questions.

## Modifications I would make next

- **County-level EV registrations** from states that publish them (e.g. California, Washington, New York) instead of the population-share estimate.
- **Drive time instead of straight-line distance**, using a road network, so mountains and water count.
- **Highway through-traffic**: travel corridors need stalls even where few EVs are registered.
- **Shared catchments**: neighboring counties currently count the same stations, so assign each EV to its nearest site to avoid double-counting supply.
- **Peak-hour demand**: size stalls for the busiest hours and holidays, not the daily average.
- **Several years of registrations** to show growth and forecast where gaps will open next.
- **Site cost and grid capacity**, so the ranking says where a new site is also practical to build.
- **AI mode with an API key**, plus a test set of questions to measure how often the generated SQL is correct.

## Reading that inspired this project

- [Tesla: Supercharger for Business](https://www.tesla.com/learn/supercharger-for-business): Tesla's own description of the network, including over 10 sessions per stall per day in the US.
- [EVWire: How Tesla Supercharging utilization has grown](https://evwire.com/p/this-is-how-tesla-supercharging-utilization-data-has-grown-over-past-years): how stall utilization has climbed over the years.
- [Basenor: Tesla Supercharger hits 9 sessions per stall daily](https://www.basenor.com/blogs/news/tesla-supercharger-hits-9-sessions-per-stall-daily-with-almost-no-wait): record utilization with very low wait rates.
- [NREL: Building the 2030 National Charging Network](https://www2.nrel.gov/news/program/2023/building-the-2030-national-charging-network): the national estimate of how many fast-charging ports the U.S. will need.
- [DuckDB-Wasm: Efficient Analytical SQL in the Browser](https://duckdb.org/2021/10/29/duckdb-wasm): the idea behind running the whole dashboard's SQL in the browser.

## Project structure

```
pipeline/   build_data.py, fetch_real.py, sample_data.py, sql/model.sql, tests/
web/        React app (src/), AI endpoint (api/ask.ts), data files (public/data/)
```
