# Supercharger Capacity Gap Planner

**Where is EV adoption outgrowing Tesla's fast-charging capacity, and where should the next stalls go?**

An interactive React dashboard that ranks U.S. counties by unmet fast-charging demand, plots them on a map against every DC fast charger in the country, and lets you ask questions in plain English. AI writes the SQL, which runs in your browser.

**Live demo:** https://supercharger-gap-planner.vercel.app · **Code:** https://github.com/jeevikabhat/ev-supercharger-gap-planner

![Dashboard](docs/dashboard.png)

## Why this problem

- The Supercharger network is busier than ever. Tesla's charging team reported average utilization of about **9-10 sessions per stall per day in 2026**, an all-time high. It has been handling peak-hour congestion with software (congestion fees, demand management) as well as new hardware.
- Non-Tesla EVs now use the network too, so where capacity goes matters more each quarter.

## Built for these teams

| Tesla team | What they say they do | What this project shows |
| --- | --- | --- |
| Charging Data Modeling | Uses data to "inform planning, siting, timing, and optimization of Tesla's EV charging infrastructure" | County-level siting model with adjustable demand assumptions |
| Energy Service Engineering - Infrastructure & Analytics | Analytics for "fleet availability across ... Supercharger" using SQL, Python, Tableau, Streamlit | SQL pipeline + self-serve dashboard |
| Charging Network Planning | Bridges data science, field deployment and executives | A tool an executive can use: sliders, map and ranked list |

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

## Design choices to talk about in interviews

- **SQL in the browser (DuckDB-WASM)**: no database server. The whole dashboard is a static site plus one small serverless function.
- **AI that shows its work**: the model only writes SQL. Numbers always come from the query, never from the model, and the SQL is visible.
- **Read-only guard**: generated SQL must be a single SELECT, checked before it runs.
- **Assumptions are sliders, not hidden constants**: stall need depends on how often EVs fast-charge, so the user controls it.
- **Stated limits**: county shortfalls overlap (neighboring counties share stations), and highway through-traffic is the obvious next input.

## Resume bullets (real-data results)

- Built a Supercharger siting dashboard (React, DuckDB-WASM, Python) on DOE and Census data covering 16,518 DC fast stations and 3,144 counties. By counting competitor networks as partial supply, I found that counting only Tesla's own chargers overstated the shortfall nearly 6× (1,092 → 192 stalls) and narrowed the real gaps to 15 counties, led by Hawaii, the Central Valley and Tucson.
- Added a natural-language analytics layer (Claude text-to-SQL, run client-side with a read-only guard) so non-technical users can query the data. Every answer shows its SQL.

## Project structure

```
pipeline/   build_data.py, fetch_real.py, sample_data.py, sql/model.sql, tests/
web/        React app (src/), AI endpoint (api/ask.ts), data files (public/data/)
```
