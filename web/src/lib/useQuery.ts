import { useEffect, useState } from "react";
import { project } from "../project";
import { runQuery, type QueryResult } from "./duck";

export function useQuery(sql: string | null) {
  const [data, setData] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!sql) return;
    let alive = true;
    runQuery(project.tables, sql)
      .then((r) => alive && setData(r))
      .catch((e) => alive && setError(String(e.message ?? e)));
    return () => {
      alive = false;
    };
  }, [sql]);
  return { data, error, loading: !data && !error };
}

export const fmt = {
  int: (v: unknown) => (typeof v === "number" ? Math.round(v).toLocaleString() : "–"),
  usd: (v: unknown) =>
    typeof v === "number" ? v.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : "–",
  pct: (v: unknown, d = 1) => (typeof v === "number" ? `${(v * 100).toFixed(d)}%` : "–"),
  num: (v: unknown, d = 1) => (typeof v === "number" ? v.toFixed(d) : "–"),
};
