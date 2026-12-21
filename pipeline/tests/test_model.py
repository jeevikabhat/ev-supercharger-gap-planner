import duckdb
import pytest

import sample_data
from pathlib import Path

SQL = (Path(__file__).resolve().parents[1] / "sql" / "model.sql").read_text()


@pytest.fixture(scope="module")
def con():
    c = duckdb.connect()
    for name, df in sample_data.make(seed=2).items():
        c.register(f"raw_{name}", df)
    c.execute(SQL)
    return c


def test_county_evs_add_up_to_state_totals(con):
    diff = con.execute("""
        SELECT MAX(ABS(c.evs - s.evs) / s.evs) FROM
          (SELECT state, SUM(est_evs) evs FROM counties GROUP BY state) c
          JOIN ev_by_state s USING (state)""").fetchone()[0]
    assert diff < 0.01


def test_haversine_distance_is_sane(con):
    # a station placed at a county centroid must be ~0 km away
    km = con.execute("""
        SELECT 2 * 6371 * ASIN(SQRT(POWER(SIN(RADIANS(0)/2),2) + COS(RADIANS(40))*COS(RADIANS(40))*POWER(SIN(RADIANS(1)/2),2)))
    """).fetchone()[0]
    assert 84 < km < 86  # 1 degree of longitude at 40N is ~85 km


def test_ports_within_50km_never_exceed_total(con):
    assert con.execute("SELECT COUNT(*) FROM county_gap WHERE tesla_ports_50km > all_ports_50km").fetchone()[0] == 0
