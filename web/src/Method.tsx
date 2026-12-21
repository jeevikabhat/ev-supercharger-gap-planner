export function Method() {
  return (
    <div className="method card">
      <h2 style={{ marginTop: 0 }}>The problem</h2>
      <p>
        Tesla's Supercharger network is busier than ever: Tesla's charging team reported average utilization of about
        9–10 sessions per stall per day in 2026, an all-time high, and has responded to peak-hour congestion with
        software (congestion fees, demand management) as well as new stalls. As other brands' EVs gain access to the
        network, deciding <i>where</i> to add capacity matters more.
      </p>
      <h2>What this tool answers</h2>
      <p>Which counties have the most EVs relative to nearby Supercharger stalls, and how many stalls would close the gap?</p>
      <h2>Data</h2>
      <ul>
        <li><b>DC fast charging stations</b>: U.S. DOE Alternative Fuels Data Center (AFDC) API, all open DC fast stations with network, location, port count and open date.</li>
        <li><b>EV registrations by state</b>: AFDC vehicle registration counts.</li>
        <li><b>County population and centroids</b>: U.S. Census Bureau population estimates and Gazetteer files.</li>
      </ul>
      <h2>Method</h2>
      <ol>
        <li>Spread each state's EVs across its counties by population share (stated assumption: adoption is even within a state).</li>
        <li>For each county centroid, count Tesla and other DC fast ports within 50 km (haversine distance in SQL).</li>
        <li>Stalls needed = EVs × fast-charge sessions per EV per month ÷ 30 ÷ target sessions per stall per day. Both inputs are sliders.</li>
        <li>Shortfall = stalls needed − Tesla ports within 50 km. Rank counties by shortfall.</li>
      </ol>
      <h2>Limits</h2>
      <p>
        Counties near each other share the same stations, so shortfalls overlap and shouldn't be summed nationally. Highway
        through-traffic is not modeled; adding interstate traffic counts (FHWA) is the natural next step.
      </p>
      <h2>Stack</h2>
      <p>
        Python + DuckDB pipeline → Parquet → React dashboard with DuckDB-WASM running SQL in the browser. The <b>Ask the data</b> tab
        sends a question and the table schema to Claude, which writes SQL; the SQL runs locally and is always shown.
      </p>
    </div>
  );
}
