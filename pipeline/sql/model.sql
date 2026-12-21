-- Inputs (registered by build_data.py): raw_stations, raw_counties, raw_ev_registrations

CREATE OR REPLACE TABLE stations AS
SELECT
    CAST(station_id AS VARCHAR)                       AS station_id,
    name,
    CASE WHEN network = 'Tesla' THEN 'Tesla' ELSE 'Other networks' END AS network_group,
    network,
    state,
    city,
    CAST(lat AS DOUBLE)                               AS lat,
    CAST(lon AS DOUBLE)                               AS lon,
    CAST(dc_ports AS INTEGER)                         AS dc_ports,
    CAST(open_date AS DATE)                           AS open_date,
    YEAR(CAST(open_date AS DATE))                     AS open_year
FROM raw_stations
WHERE lat IS NOT NULL AND lon IS NOT NULL AND dc_ports > 0;

-- Latest EV count per state, plus the year before for growth
CREATE OR REPLACE TABLE ev_by_state AS
WITH ranked AS (
    SELECT state, year, evs,
           LAG(evs) OVER (PARTITION BY state ORDER BY year) AS evs_prev_year,
           ROW_NUMBER() OVER (PARTITION BY state ORDER BY year DESC) AS rn
    FROM raw_ev_registrations
)
SELECT state, year AS latest_year, evs, evs_prev_year,
       evs / NULLIF(evs_prev_year, 0) - 1 AS ev_growth_yoy
FROM ranked WHERE rn = 1;

-- Spread each state's EVs across its counties by population share.
-- Assumption (stated in the app): adoption is uniform within a state.
CREATE OR REPLACE TABLE counties AS
SELECT
    c.county_fips, c.county, c.state,
    CAST(c.lat AS DOUBLE) AS lat, CAST(c.lon AS DOUBLE) AS lon,
    c.population,
    CAST(ROUND(e.evs * c.population / SUM(c.population) OVER (PARTITION BY c.state)) AS INTEGER) AS est_evs
FROM raw_counties c
JOIN ev_by_state e USING (state);

-- Supply within 50 km of each county centroid (haversine distance).
CREATE OR REPLACE TABLE county_gap AS
WITH pairs AS (
    SELECT
        c.county_fips, s.network_group, s.dc_ports,
        2 * 6371 * ASIN(SQRT(
            POWER(SIN(RADIANS(s.lat - c.lat) / 2), 2) +
            COS(RADIANS(c.lat)) * COS(RADIANS(s.lat)) * POWER(SIN(RADIANS(s.lon - c.lon) / 2), 2)
        )) AS km
    FROM counties c
    JOIN stations s ON ABS(s.lat - c.lat) < 3 AND ABS(s.lon - c.lon) < 4   -- prefilter box
),
agg AS (
    SELECT
        county_fips,
        CAST(SUM(dc_ports) FILTER (WHERE network_group = 'Tesla' AND km <= 50) AS INTEGER) AS tesla_ports_50km,
        CAST(SUM(dc_ports) FILTER (WHERE km <= 50) AS INTEGER)            AS all_ports_50km,
        MIN(km) FILTER (WHERE network_group = 'Tesla')                    AS nearest_tesla_km
    FROM pairs GROUP BY county_fips
)
SELECT
    c.*,
    COALESCE(a.tesla_ports_50km, 0)                               AS tesla_ports_50km,
    COALESCE(a.all_ports_50km, 0)                                 AS all_ports_50km,
    ROUND(COALESCE(a.nearest_tesla_km, 999), 1)                   AS nearest_tesla_km,
    ROUND(c.est_evs / (COALESCE(a.tesla_ports_50km, 0) + 1), 1)   AS evs_per_tesla_port
FROM counties c
LEFT JOIN agg a USING (county_fips);

CREATE OR REPLACE TABLE state_summary AS
SELECT
    e.state, e.evs, e.ev_growth_yoy,
    CAST(COALESCE(SUM(s.dc_ports) FILTER (WHERE s.network_group = 'Tesla'), 0) AS INTEGER) AS tesla_ports,
    CAST(COALESCE(SUM(s.dc_ports), 0) AS INTEGER)                         AS all_dcfc_ports,
    ROUND(e.evs / NULLIF(SUM(s.dc_ports), 0), 1)                          AS evs_per_dcfc_port,
    ROUND(e.evs / NULLIF(SUM(s.dc_ports) FILTER (WHERE s.network_group = 'Tesla'), 0), 1) AS evs_per_tesla_port
FROM ev_by_state e
LEFT JOIN stations s USING (state)
GROUP BY e.state, e.evs, e.ev_growth_yoy;

CREATE OR REPLACE TABLE port_growth AS
SELECT open_year AS year, network_group,
       CAST(SUM(dc_ports) AS INTEGER) AS ports_opened,
       CAST(SUM(SUM(dc_ports)) OVER (PARTITION BY network_group ORDER BY open_year) AS INTEGER) AS cumulative_ports
FROM stations
WHERE open_year IS NOT NULL
GROUP BY open_year, network_group;
