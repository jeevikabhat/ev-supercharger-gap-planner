"""Build the dashboard's data files.

    python build_data.py            # generated sample (works offline)
    python build_data.py --real     # public AFDC + Census data (see fetch_real.py)

Writes Arrow IPC files (+ meta.json) into ../web/public/data/, which the
React app loads into DuckDB-WASM in the browser.
"""
from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path

import duckdb
import pyarrow as pa

HERE = Path(__file__).parent
OUT = HERE.parent / "web" / "public" / "data"
EXPORT_TABLES = ["stations", "county_gap", "state_summary", "port_growth"]


def build(real: bool = False) -> None:
    if real:
        import fetch_real
        frames = fetch_real.load()
    else:
        import sample_data
        frames = sample_data.make()

    con = duckdb.connect()
    for name, df in frames.items():
        con.register(f"raw_{name}", df)
    con.execute((HERE / "sql" / "model.sql").read_text())

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.parquet"):
        old.unlink()
    for t in EXPORT_TABLES:
        tbl = con.sql(f"SELECT * FROM {t}").to_arrow_table()
        with pa.OSFile(str(OUT / f"{t}.arrow"), "wb") as sink, pa.ipc.new_stream(sink, tbl.schema) as w:
            w.write_table(tbl)
        n = tbl.num_rows
        print(f"{t:15s} {n:>7,} rows")

    meta = {
        "source": "real" if real else "sample",
        "built_at": date.today().isoformat(),
        "notes": "" if real else "Sample counties and stations are generated; layout and logic match the real pipeline.",
    }
    (OUT / "meta.json").write_text(json.dumps(meta, indent=2))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--real", action="store_true")
    build(p.parse_args().real)
