"""Runs every dashboard query and every example question's SQL against the
built data files, so a pipeline change can't silently break the website.

    cd pipeline && python build_data.py && pytest -q
"""
import json
from pathlib import Path

import duckdb
import pyarrow as pa
import pytest

WEB = Path(__file__).resolve().parents[2] / "web"
DATA = WEB / "public" / "data"
QUERIES = json.loads((WEB / "src" / "queries.json").read_text())


@pytest.fixture(scope="module")
def con():
    c = duckdb.connect()
    for f in DATA.glob("*.arrow"):
        with pa.OSFile(str(f), "rb") as src:
            c.register(f.stem, pa.ipc.open_stream(src).read_all())
    return c


@pytest.mark.parametrize("name", sorted(QUERIES["dashboard"]))
def test_dashboard_query(con, name):
    rows = con.execute(QUERIES["dashboard"][name]).fetchall()
    assert rows, f"{name} returned no rows"


@pytest.mark.parametrize("ex", QUERIES["examples"], ids=lambda e: e["q"][:40])
def test_example_question(con, ex):
    res = con.execute(ex["sql"])
    cols = [d[0] for d in res.description]
    assert res.fetchall(), "no rows"
    chart = ex["chart"]
    if chart["type"] != "table":
        assert chart["x"] in cols and all(y in cols for y in chart["y"])


def test_meta_file():
    meta = json.loads((DATA / "meta.json").read_text())
    assert meta["source"] in ("sample", "real", "estimates")
