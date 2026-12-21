"""Load the real public data.

1. DC fast charging stations - U.S. DOE Alternative Fuels Data Center (AFDC)
   API. Free key: https://developer.nlr.gov/signup/  ->  export NREL_API_KEY=...
2. County population + centroid - U.S. Census Bureau (downloaded automatically).
3. EV registrations by state - AFDC "Electric Vehicle Registrations by State".
   https://afdc.energy.gov/data/10962 -> Download -> Excel spreadsheet.
   Save it unchanged as data/raw/ev_registrations.xlsx (the year is read from
   its title). Or provide data/raw/ev_registrations.csv with columns
   state,year,evs, which also allows several years for growth.

If an automatic download fails (URLs move), the error says which file to
download by hand and where to put it.
"""
from __future__ import annotations

import io
import os
import re
import zipfile
from pathlib import Path

import pandas as pd
import requests

RAW = Path(__file__).parent / "data" / "raw"
AFDC_URL = ("https://developer.nlr.gov/api/alt-fuel-stations/v1.csv"
            "?api_key={key}&fuel_type=ELEC&status=E&ev_charging_level=dc_fast&country=US&limit=all")
CENSUS_POP_URL = ("https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/counties/totals/"
                  "co-est2024-alldata.csv")
GAZETTEER_URL = ("https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/"
                 "2024_Gaz_counties_national.zip")
# Where people live in each county (2020 Census mean center of population).
# A county's geographic center can sit in empty desert far from its towns.
CENPOP_URL = "https://www2.census.gov/geo/docs/reference/cenpop2020/county/CenPop2020_Mean_CO.txt"

STATE_ABBR = {
    "Alabama": "AL", "Alaska": "AK", "Arizona": "AZ", "Arkansas": "AR", "California": "CA", "Colorado": "CO",
    "Connecticut": "CT", "Delaware": "DE", "District of Columbia": "DC", "Florida": "FL", "Georgia": "GA",
    "Hawaii": "HI", "Idaho": "ID", "Illinois": "IL", "Indiana": "IN", "Iowa": "IA", "Kansas": "KS",
    "Kentucky": "KY", "Louisiana": "LA", "Maine": "ME", "Maryland": "MD", "Massachusetts": "MA",
    "Michigan": "MI", "Minnesota": "MN", "Mississippi": "MS", "Missouri": "MO", "Montana": "MT",
    "Nebraska": "NE", "Nevada": "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM",
    "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", "Ohio": "OH", "Oklahoma": "OK",
    "Oregon": "OR", "Pennsylvania": "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD",
    "Tennessee": "TN", "Texas": "TX", "Utah": "UT", "Vermont": "VT", "Virginia": "VA", "Washington": "WA",
    "West Virginia": "WV", "Wisconsin": "WI", "Wyoming": "WY",
}


def _download(url: str, dest: Path) -> Path:
    if dest.exists():
        return dest
    r = requests.get(url, timeout=120)
    if r.status_code != 200:
        raise RuntimeError(f"Download failed ({r.status_code}). Get it by hand:\n  {url}\n  -> save as {dest}")
    dest.write_bytes(r.content)
    return dest


def _pick(df: pd.DataFrame, *names: str) -> str:
    for n in names:
        if n in df.columns:
            return n
    raise KeyError(f"none of {names} in columns {list(df.columns)[:20]}...")


def stations() -> pd.DataFrame:
    key = os.environ.get("NREL_API_KEY")
    dest = RAW / "afdc_dcfc_stations.csv"
    if not dest.exists():
        if not key:
            raise RuntimeError("Set NREL_API_KEY (free at https://developer.nlr.gov/signup/) to download stations.")
        _download(AFDC_URL.format(key=key), dest)
    df = pd.read_csv(dest, low_memory=False)
    out = pd.DataFrame({
        "station_id": df[_pick(df, "ID", "id")],
        "name": df[_pick(df, "Station Name", "station_name")],
        "network": df[_pick(df, "EV Network", "ev_network")].fillna("Other"),
        "state": df[_pick(df, "State", "state")],
        "city": df[_pick(df, "City", "city")],
        "lat": df[_pick(df, "Latitude", "latitude")],
        "lon": df[_pick(df, "Longitude", "longitude")],
        "dc_ports": pd.to_numeric(df[_pick(df, "EV DC Fast Count", "ev_dc_fast_num")], errors="coerce").fillna(0).astype(int),
        "open_date": pd.to_datetime(df[_pick(df, "Open Date", "open_date")], errors="coerce"),
    })
    out["network"] = out["network"].where(~out["network"].str.contains("Tesla", case=False), "Tesla")
    return out[out["dc_ports"] > 0]


def counties() -> pd.DataFrame:
    pop_path = _download(CENSUS_POP_URL, RAW / "co-est2024-alldata.csv")
    pop = pd.read_csv(pop_path, encoding="latin-1", dtype={"STATE": str, "COUNTY": str})
    pop = pop[pop["SUMLEV"] == 50]
    pop["county_fips"] = pop["STATE"].str.zfill(2) + pop["COUNTY"].str.zfill(3)
    pop_col = sorted(c for c in pop.columns if c.startswith("POPESTIMATE"))[-1]

    gz_path = _download(GAZETTEER_URL, RAW / "gazetteer_counties.zip")
    with zipfile.ZipFile(gz_path) as z:
        name = [n for n in z.namelist() if n.endswith(".txt")][0]
        gz = pd.read_csv(io.BytesIO(z.read(name)), sep="\t", dtype={"GEOID": str})
    gz.columns = [c.strip() for c in gz.columns]

    cp_path = _download(CENPOP_URL, RAW / "cenpop2020_counties.txt")
    cp = pd.read_csv(cp_path, encoding="utf-8-sig", dtype={"STATEFP": str, "COUNTYFP": str})
    cp["county_fips"] = cp["STATEFP"].str.zfill(2) + cp["COUNTYFP"].str.zfill(3)

    df = pop.merge(gz[["GEOID", "INTPTLAT", "INTPTLONG"]], left_on="county_fips", right_on="GEOID")
    df = df.merge(cp[["county_fips", "LATITUDE", "LONGITUDE"]], on="county_fips", how="left")
    # Counties created after 2020 (Connecticut's planning regions) have no 2020
    # population center: fall back to the geographic interior point.
    fallback = df["LATITUDE"].isna()
    if fallback.any():
        print(f"population centers: {fallback.sum()} counties fall back to the geographic point "
              f"({', '.join(df.loc[fallback, 'CTYNAME'].head(10))})")
    return pd.DataFrame({
        "county_fips": df["county_fips"], "county": df["CTYNAME"],
        "state": df["STNAME"].map(STATE_ABBR),
        "lat": df["LATITUDE"].fillna(df["INTPTLAT"]), "lon": df["LONGITUDE"].fillna(df["INTPTLONG"]),
        "population": df[pop_col].astype(int),
    }).dropna(subset=["state"])


def _read_afdc_xlsx(path: Path) -> pd.DataFrame:
    """Parse the AFDC download as-is: title row with the year, a State /
    Registration Count header row, one row per state, then a Total row."""
    grid = pd.read_excel(path, sheet_name=0, header=None, dtype=object)
    header = next(i for i, row in grid.iterrows()
                  if any(str(v).strip() == "State" for v in row))
    year = None
    for v in grid.iloc[:header].to_numpy().ravel():
        if pd.notna(v) and (m := re.search(r"\b(19|20)\d{2}\b", str(v))):
            year = int(m.group(0))
    if year is None:
        raise ValueError(f"No year found in the title rows of {path}")
    df = grid.iloc[header + 1:].copy()
    df.columns = [str(c).strip() for c in grid.iloc[header]]
    df = df[["State", "Registration Count"]].dropna()
    df = df[df["State"].astype(str).str.strip().isin(STATE_ABBR)]   # drops Total and notes
    return pd.DataFrame({"state": df["State"].str.strip(), "year": year,
                         "evs": pd.to_numeric(df["Registration Count"]).astype(int)})


def ev_registrations() -> pd.DataFrame:
    csv, xlsx = RAW / "ev_registrations.csv", RAW / "ev_registrations.xlsx"
    if csv.exists():
        df = pd.read_csv(csv)
    elif xlsx.exists():
        df = _read_afdc_xlsx(xlsx)
    else:
        raise RuntimeError(f"Missing EV registrations. Download the Excel file from "
                           f"https://afdc.energy.gov/data/10962 and save it as {xlsx}")
    df["state"] = df["state"].map(lambda s: STATE_ABBR.get(s, s))
    return df[["state", "year", "evs"]]


def load() -> dict[str, pd.DataFrame]:
    RAW.mkdir(parents=True, exist_ok=True)
    return {"stations": stations(), "counties": counties(), "ev_registrations": ev_registrations()}
