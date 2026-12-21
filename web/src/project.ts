import queries from "./queries.json";
import { describeSchema, type ProjectDef } from "./lib/projectTypes";
import type { ChartSpec } from "./lib/ai";

export type { TableDef } from "./lib/projectTypes";

export const project: ProjectDef = {
  eyebrow: "EV charging network planning",
  title: "Supercharger Capacity Gap Planner",
  tagline:
    "Where is EV adoption outgrowing Tesla's fast-charging capacity? Ranks U.S. counties by unmet charging demand so the next stalls go where queues will form.",
  accent: "#e31937",
  footer: "Independent analysis using public DOE AFDC and U.S. Census data; not affiliated with Tesla",
  aiContext:
    "Project: planning where to add Tesla Supercharger stalls. Stations are DC fast chargers from the DOE AFDC; network_group is 'Tesla' or 'Other networks'. County EVs are estimated by spreading each state's registered EVs by population share. 'Within 50 km' is measured from the county centroid.",
  tables: [
    {
      name: "stations",
      file: "stations.arrow",
      description: "One row per open DC fast charging station in the U.S.",
      columns: [
        { name: "station_id", type: "VARCHAR", desc: "AFDC station id" },
        { name: "name", type: "VARCHAR", desc: "station name" },
        { name: "network_group", type: "VARCHAR", desc: "'Tesla' or 'Other networks'" },
        { name: "network", type: "VARCHAR", desc: "operator network name" },
        { name: "state", type: "VARCHAR", desc: "two-letter state code" },
        { name: "city", type: "VARCHAR", desc: "city" },
        { name: "lat", type: "DOUBLE", desc: "latitude" },
        { name: "lon", type: "DOUBLE", desc: "longitude" },
        { name: "dc_ports", type: "INTEGER", desc: "number of DC fast ports (stalls)" },
        { name: "open_date", type: "DATE", desc: "date the station opened" },
        { name: "open_year", type: "BIGINT", desc: "year opened" },
      ],
    },
    {
      name: "county_gap",
      file: "county_gap.arrow",
      description: "One row per county: estimated EVs and fast-charging supply nearby",
      columns: [
        { name: "county_fips", type: "VARCHAR", desc: "county FIPS code" },
        { name: "county", type: "VARCHAR", desc: "county name" },
        { name: "state", type: "VARCHAR", desc: "two-letter state code" },
        { name: "lat", type: "DOUBLE", desc: "county centroid latitude" },
        { name: "lon", type: "DOUBLE", desc: "county centroid longitude" },
        { name: "population", type: "BIGINT", desc: "residents" },
        { name: "est_evs", type: "INTEGER", desc: "estimated registered EVs in the county" },
        { name: "tesla_ports_50km", type: "INTEGER", desc: "Tesla DC fast ports within 50 km" },
        { name: "all_ports_50km", type: "INTEGER", desc: "DC fast ports of all networks within 50 km" },
        { name: "nearest_tesla_km", type: "DOUBLE", desc: "distance to nearest Supercharger in km (999 = none nearby)" },
        { name: "evs_per_tesla_port", type: "DOUBLE", desc: "est_evs / (tesla_ports_50km + 1)" },
      ],
    },
    {
      name: "state_summary",
      file: "state_summary.arrow",
      description: "One row per state",
      columns: [
        { name: "state", type: "VARCHAR", desc: "two-letter state code" },
        { name: "evs", type: "BIGINT", desc: "registered EVs, latest year" },
        { name: "ev_growth_yoy", type: "DOUBLE", desc: "EV registrations growth vs prior year (0.2 = 20%); NULL for every state when only one year of registrations is loaded" },
        { name: "tesla_ports", type: "INTEGER", desc: "Tesla DC fast ports" },
        { name: "all_dcfc_ports", type: "INTEGER", desc: "DC fast ports, all networks" },
        { name: "evs_per_dcfc_port", type: "DOUBLE", desc: "EVs per DC fast port" },
        { name: "evs_per_tesla_port", type: "DOUBLE", desc: "EVs per Tesla port" },
      ],
    },
    {
      name: "port_growth",
      file: "port_growth.arrow",
      description: "DC fast ports opened per year by network group",
      columns: [
        { name: "year", type: "BIGINT", desc: "year" },
        { name: "network_group", type: "VARCHAR", desc: "'Tesla' or 'Other networks'" },
        { name: "ports_opened", type: "INTEGER", desc: "ports opened that year" },
        { name: "cumulative_ports", type: "INTEGER", desc: "running total of ports" },
      ],
    },
  ],
  examples: queries.examples.map((e) => ({ ...e, chart: e.chart as ChartSpec })),
};

export const Q = queries.dashboard;
export const schemaForPrompt = () => describeSchema(project.tables);
