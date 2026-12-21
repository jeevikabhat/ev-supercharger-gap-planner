import { useMemo, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip as MapTip } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { Q } from "./project";
import { fmt, useQuery } from "./lib/useQuery";
import { Card, DataTable, Kpi, Loading, ResultChart } from "./components/ui";

// Stall-need model. Inputs are sliders because they are assumptions:
//  - sessions per EV per month: how often an average EV uses DC fast charging
//  - target sessions per stall per day: Tesla reports a network average of ~9-10;
//    planning below that leaves headroom so peak hours don't queue.
//  - other-network weight: EVs also charge on other networks (adapters, NACS),
//    so each non-Tesla port counts as this fraction of a Supercharger stall.
//    0 = Tesla supply only, 1 = every DC fast port counts the same.
function shortfallSql(sessionsPerEvMonth: number, targetPerStallDay: number, otherWeight: number, minEvs: number) {
  return `
    WITH m AS (
      SELECT county, state, lat, lon, est_evs, tesla_ports_50km, nearest_tesla_km,
             all_ports_50km - tesla_ports_50km AS other_ports_50km,
             CEIL(est_evs * ${sessionsPerEvMonth} / 30.0 / ${targetPerStallDay}) AS stalls_needed
      FROM county_gap
      WHERE est_evs >= ${minEvs}
    )
    SELECT *,
           ROUND(tesla_ports_50km + ${otherWeight} * other_ports_50km) AS effective_supply,
           GREATEST(stalls_needed - ROUND(tesla_ports_50km + ${otherWeight} * other_ports_50km), 0) AS stall_shortfall
    FROM m
    ORDER BY stall_shortfall DESC, est_evs DESC
    LIMIT 40`;
}

export function Dashboard() {
  const [sessions, setSessions] = useState(2);
  const [target, setTarget] = useState(8);
  const [otherWeight, setOtherWeight] = useState(0.5);
  const kpis = useQuery(Q.kpis);
  const growth = useQuery(Q.growth);
  const states = useQuery(Q.states);
  const stations = useQuery(Q.stations_map);
  const distance = useQuery(Q.distance_by_state);
  const teslaShare = useQuery(Q.tesla_share_by_state);
  const opened = useQuery(Q.ports_opened_by_year);
  const access = useQuery(Q.access_by_county_size);
  const sql = useMemo(() => shortfallSql(sessions, target, otherWeight, 500), [sessions, target, otherWeight]);
  const gaps = useQuery(sql);

  const k = kpis.data?.rows[0];
  const totalShortfall = gaps.data?.rows.reduce((s, r) => s + Number(r.stall_shortfall ?? 0), 0);
  const topGaps = gaps.data ? { ...gaps.data, rows: gaps.data.rows.filter((r) => Number(r.stall_shortfall) > 0) } : null;

  return (
    <>
      <div className="kpis">
        <Kpi label="Tesla DC fast ports" value={fmt.int(k?.tesla_ports)} note={`${fmt.int(k?.tesla_sites)} sites`} />
        <Kpi label="EVs per Tesla port (U.S.)" value={fmt.int(k?.evs_per_tesla_port)} />
        <Kpi label="Counties ≥1,000 EVs with no Supercharger in 50 km" value={fmt.int(k?.uncovered_counties)} />
        <Kpi label="Stall shortfall, top 40 counties" value={fmt.int(totalShortfall)} note="at the assumptions below" />
      </div>

      <div className="grid">
        <Card title="Where the next stalls should go" subtitle="Red: Superchargers · grey: other networks · orange circles: counties with a stall shortfall (size = shortfall)" wide>
          <div className="controls">
            <label>
              Fast-charge sessions per EV per month: <b>{sessions}</b>
              <input type="range" min={0.5} max={6} step={0.5} value={sessions} onChange={(e) => setSessions(+e.target.value)} />
            </label>
            <label>
              Target sessions per stall per day: <b>{target}</b>
              <input type="range" min={4} max={14} step={1} value={target} onChange={(e) => setTarget(+e.target.value)} />
            </label>
            <label>
              A non-Tesla port counts as: <b>{Math.round(otherWeight * 100)}%</b> of a Supercharger
              <input type="range" min={0} max={1} step={0.1} value={otherWeight} onChange={(e) => setOtherWeight(+e.target.value)} />
            </label>
          </div>
          <div style={{ height: 440, borderRadius: 10, overflow: "hidden" }}>
            <MapContainer center={[39, -97]} zoom={4} style={{ height: "100%" }} preferCanvas scrollWheelZoom={false}>
              <TileLayer attribution="&copy; OpenStreetMap contributors" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
              {stations.data?.rows.map((s, i) => (
                <CircleMarker key={i} center={[Number(s.lat), Number(s.lon)]} radius={s.network_group === "Tesla" ? 2.5 : 1.8}
                  pathOptions={{ color: s.network_group === "Tesla" ? "#e31937" : "#94a3b8", weight: 0, fillOpacity: 0.7 }} />
              ))}
              {topGaps?.rows.map((g, i) => (
                <CircleMarker key={`g${i}`} center={[Number(g.lat), Number(g.lon)]} radius={4 + Math.sqrt(Number(g.stall_shortfall)) * 1.6}
                  pathOptions={{ color: "#ea580c", weight: 1.5, fillOpacity: 0.35 }}>
                  <MapTip>
                    {String(g.county)}, {String(g.state)}: {fmt.int(g.est_evs)} EVs, {fmt.int(g.tesla_ports_50km)} Tesla + {fmt.int(g.other_ports_50km)} other ports in 50 km, short {fmt.int(g.stall_shortfall)} stalls
                  </MapTip>
                </CircleMarker>
              ))}
            </MapContainer>
          </div>
        </Card>

        <Card title="Priority counties" subtitle="Stalls needed = est. EVs × sessions per month ÷ 30 ÷ target sessions per stall per day. Supply = Tesla ports + other ports × the slider's share. Shortfall = needed − supply." wide>
          {topGaps ? (
            <DataTable result={{ columns: ["county", "state", "est_evs", "tesla_ports_50km", "other_ports_50km", "stalls_needed", "effective_supply", "stall_shortfall"], rows: topGaps.rows.slice(0, 15) }} />
          ) : (
            <Loading error={gaps.error} />
          )}
        </Card>

        <Card title="Cumulative DC fast ports" subtitle="Tesla vs all other networks, by year opened">
          {growth.data ? <ResultChart result={growth.data} spec={{ type: "line", x: "year", y: ["tesla", "other_networks"] }} /> : <Loading error={growth.error} />}
        </Card>
        <Card title="Most strained states" subtitle="EVs per DC fast port (all networks) and per Tesla port">
          {states.data ? <ResultChart result={states.data} spec={{ type: "bar", x: "state", y: ["evs_per_dcfc_port", "evs_per_tesla_port"] }} /> : <Loading error={states.error} />}
        </Card>

        <Card title="Farthest from a Supercharger" subtitle="Average km from where EV owners live to the nearest Supercharger, weighted by EVs (top 15 states)">
          {distance.data ? <ResultChart result={distance.data} spec={{ type: "bar", x: "state", y: ["avg_km_to_supercharger"] }} /> : <Loading error={distance.error} />}
        </Card>
        <Card title="Where other networks have caught up" subtitle="Tesla's share of DC fast ports, lowest 15 states (50+ ports)">
          {teslaShare.data ? <ResultChart result={teslaShare.data} spec={{ type: "bar", x: "state", y: ["tesla_share"] }} /> : <Loading error={teslaShare.error} />}
        </Card>
        <Card title="New DC fast ports per year" subtitle="Ports opened each year, Tesla vs all other networks (stations open today)">
          {opened.data ? <ResultChart result={opened.data} spec={{ type: "bar", x: "year", y: ["tesla", "other_networks"] }} /> : <Loading error={opened.error} />}
        </Card>
        <Card title="Rural vs urban access" subtitle="Share of EVs with no charger within 50 km, by county population">
          {access.data ? <ResultChart result={access.data} spec={{ type: "bar", x: "county_size", y: ["share_no_supercharger", "share_no_fast_charger"] }} /> : <Loading error={access.error} />}
        </Card>
      </div>
    </>
  );
}
