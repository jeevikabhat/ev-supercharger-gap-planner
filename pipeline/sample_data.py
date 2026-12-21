"""Generated sample data in the same shape as the real public sources, so the
dashboard runs before you download anything. Clearly labeled as sample in
the app. State centroids and populations are rounded approximations.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

# state, approx centroid lat, lon, population (millions), relative EV adoption
STATES = [
    ("CA", 37.2, -119.5, 39.0, 4.0), ("TX", 31.0, -99.3, 30.5, 1.0), ("FL", 28.6, -82.4, 22.6, 1.1),
    ("NY", 42.9, -75.5, 19.6, 1.0), ("PA", 40.9, -77.8, 13.0, 0.7), ("IL", 40.0, -89.2, 12.5, 0.9),
    ("OH", 40.3, -82.8, 11.8, 0.5), ("GA", 32.7, -83.4, 11.0, 0.9), ("NC", 35.5, -79.4, 10.8, 0.8),
    ("MI", 44.3, -85.4, 10.0, 0.6), ("NJ", 40.2, -74.6, 9.3, 1.6), ("VA", 37.5, -78.8, 8.7, 1.1),
    ("WA", 47.4, -120.5, 7.8, 2.2), ("AZ", 34.3, -111.7, 7.4, 1.4), ("TN", 35.8, -86.3, 7.1, 0.6),
    ("MA", 42.3, -71.8, 7.0, 1.4), ("IN", 39.9, -86.3, 6.9, 0.4), ("MD", 39.0, -76.8, 6.2, 1.3),
    ("MO", 38.4, -92.5, 6.2, 0.4), ("WI", 44.6, -89.9, 5.9, 0.5), ("CO", 39.0, -105.5, 5.9, 2.0),
    ("MN", 46.3, -94.3, 5.7, 0.7), ("SC", 33.9, -80.9, 5.4, 0.6), ("AL", 32.8, -86.8, 5.1, 0.3),
    ("LA", 31.1, -92.0, 4.6, 0.3), ("KY", 37.5, -85.3, 4.5, 0.3), ("OR", 43.9, -120.6, 4.3, 1.8),
    ("OK", 35.6, -97.5, 4.1, 0.4), ("CT", 41.6, -72.7, 3.6, 1.2), ("UT", 39.3, -111.7, 3.4, 1.3),
    ("NV", 39.3, -116.6, 3.2, 1.6), ("IA", 42.1, -93.5, 3.2, 0.3), ("AR", 34.9, -92.4, 3.1, 0.3),
    ("KS", 38.5, -98.4, 2.9, 0.4), ("MS", 32.7, -89.7, 2.9, 0.2), ("NM", 34.4, -106.1, 2.1, 0.6),
    ("NE", 41.5, -99.8, 2.0, 0.4), ("ID", 44.4, -114.6, 2.0, 0.6), ("WV", 38.6, -80.6, 1.8, 0.2),
    ("HI", 20.8, -156.3, 1.4, 2.0), ("NH", 43.7, -71.6, 1.4, 0.8), ("ME", 45.4, -69.2, 1.4, 0.7),
    ("MT", 47.0, -109.6, 1.1, 0.4), ("RI", 41.7, -71.5, 1.1, 0.8), ("DE", 39.0, -75.5, 1.0, 0.9),
    ("SD", 44.4, -100.2, 0.9, 0.2), ("ND", 47.5, -100.5, 0.8, 0.2), ("AK", 64.0, -150.0, 0.7, 0.3),
    ("VT", 44.1, -72.7, 0.6, 1.2), ("WY", 43.0, -107.5, 0.6, 0.2),
]
EVS_PER_MILLION_BASE = 7000  # scales adoption to a plausible national total


def make(seed: int = 11) -> dict[str, pd.DataFrame]:
    rng = np.random.default_rng(seed)
    counties, regs, stations = [], [], []
    for st, lat, lon, pop_m, adopt in STATES:
        n_cty = max(4, int(8 + pop_m * 2))
        pops = rng.lognormal(0, 1.3, n_cty)
        pops = pops / pops.sum() * pop_m * 1e6
        spread = 1.6 if st not in ("AK", "HI") else 1.0
        for i, p in enumerate(pops):
            counties.append({
                "county_fips": f"{st}{i:03d}", "county": f"{st} County {i + 1}", "state": st,
                "lat": lat + rng.normal(0, spread), "lon": lon + rng.normal(0, spread * 1.3),
                "population": int(p),
            })
        evs_now = pop_m * EVS_PER_MILLION_BASE * adopt * rng.uniform(0.85, 1.15)
        for year, frac in zip(range(2021, 2026), (0.30, 0.45, 0.65, 0.83, 1.0)):
            regs.append({"state": st, "year": year, "evs": int(evs_now * frac)})

    cdf = pd.DataFrame(counties)
    # stations cluster in bigger counties; Tesla ~ half of DC fast ports, bigger sites
    weights = cdf["population"] ** 0.8
    n_sites = 4200
    idx = rng.choice(len(cdf), size=n_sites, p=weights / weights.sum())
    for k, ci in enumerate(idx):
        c = cdf.iloc[ci]
        tesla = rng.random() < 0.38
        year = int(rng.choice(range(2014, 2026), p=np.linspace(0.3, 1.6, 12) / np.linspace(0.3, 1.6, 12).sum()))
        stations.append({
            "station_id": k, "name": f"{'Supercharger' if tesla else 'DC Fast'} {c.county}",
            "network": "Tesla" if tesla else rng.choice(["Electrify America", "EVgo", "ChargePoint", "Other"]),
            "state": c.state, "city": c.county,
            "lat": c.lat + rng.normal(0, 0.15), "lon": c.lon + rng.normal(0, 0.15),
            "dc_ports": int(rng.choice([8, 12, 16, 24]) if tesla else rng.choice([1, 2, 4, 6])),
            "open_date": pd.Timestamp(year=year, month=int(rng.integers(1, 13)), day=1),
        })
    return {"counties": cdf, "ev_registrations": pd.DataFrame(regs), "stations": pd.DataFrame(stations)}
