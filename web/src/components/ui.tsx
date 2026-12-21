import type { ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import type { QueryResult } from "../lib/duck";
import type { ChartSpec } from "../lib/ai";

const SERIES = ["var(--accent)", "#64748b", "#0ea5e9", "#f59e0b", "#8b5cf6"];

export function Kpi({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {note && <div className="kpi-note">{note}</div>}
    </div>
  );
}

export function Card({ title, subtitle, children, wide }: { title: string; subtitle?: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`card${wide ? " wide" : ""}`}>
      <h3>{title}</h3>
      {subtitle && <p className="sub">{subtitle}</p>}
      {children}
    </section>
  );
}

export function Loading({ error }: { error?: string | null }) {
  return <div className={error ? "error" : "loading"}>{error ?? "Loading…"}</div>;
}

function numeric(result: QueryResult, col: string) {
  return result.rows.some((r) => typeof r[col] === "number");
}

export function guessChart(result: QueryResult): ChartSpec {
  const [first, ...rest] = result.columns;
  const ys = rest.filter((c) => numeric(result, c));
  if (!first || ys.length === 0 || result.rows.length < 2) return { type: "table" };
  const isTime = /month|date|year|period|week/i.test(first);
  return { type: isTime ? "line" : "bar", x: first, y: ys.slice(0, 3) };
}

const isRateCol = (c: string) => /rate|share|margin|pct|percent/i.test(c);
const compact = (v: number) => Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : Math.abs(v) >= 1e4 ? `${(v / 1e3).toFixed(0)}k` : v.toLocaleString();

export function ResultChart({ result, spec, height = 300 }: { result: QueryResult; spec?: ChartSpec; height?: number }) {
  const s = spec && spec.type !== "table" && spec.x && result.columns.includes(spec.x) ? spec : guessChart(result);
  const ys = (s.y ?? []).filter((y) => result.columns.includes(y) && numeric(result, y));
  if (s.type === "table" || !s.x || ys.length === 0) return <DataTable result={result} />;
  const Chart = s.type === "line" ? LineChart : BarChart;
  // rates (0-1) are shown as percentages; long category labels are angled
  const asPct = ys.every(isRateCol) && result.rows.every((r) => ys.every((y) => r[y] == null || Math.abs(Number(r[y])) <= 1.5));
  const yFmt = (v: number) => (asPct ? `${(v * 100).toFixed(1)}%` : compact(v));
  const longLabels = s.type === "bar" && result.rows.some((r) => String(r[s.x!] ?? "").length > 9);
  return (
    <ResponsiveContainer width="100%" height={height + (longLabels ? 50 : 0)}>
      <Chart data={result.rows} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--grid)" />
        <XAxis dataKey={s.x} tick={{ fontSize: 11 }} interval={s.type === "bar" ? 0 : "preserveStartEnd"}
          angle={longLabels ? -30 : 0} textAnchor={longLabels ? "end" : "middle"} height={longLabels ? 80 : 30} />
        <YAxis tick={{ fontSize: 12 }} width={64} tickFormatter={yFmt} />
        <Tooltip formatter={(v) => (typeof v === "number" ? (asPct ? yFmt(v) : v.toLocaleString(undefined, { maximumFractionDigits: 2 })) : v)} />
        {ys.length > 1 && <Legend />}
        {ys.map((y, i) =>
          s.type === "line" ? (
            <Line key={y} dataKey={y} stroke={SERIES[i % SERIES.length]} dot={false} strokeWidth={2} />
          ) : (
            <Bar key={y} dataKey={y} fill={SERIES[i % SERIES.length]} radius={[3, 3, 0, 0]} />
          )
        )}
      </Chart>
    </ResponsiveContainer>
  );
}

export function DataTable({ result, max = 50 }: { result: QueryResult; max?: number }) {
  const pctCols = new Set(
    result.columns.filter((c) => /rate|share|margin|change|pct/i.test(c) && result.rows.every((r) => r[c] == null || (typeof r[c] === "number" && Math.abs(Number(r[c])) <= 1.5)))
  );
  const show = (c: string, v: unknown) =>
    typeof v === "number"
      ? pctCols.has(c) ? `${(v * 100).toFixed(1)}%` : v.toLocaleString(undefined, { maximumFractionDigits: 3 })
      : typeof v === "boolean" ? (v ? "yes" : "") : String(v ?? "");
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>{result.columns.map((c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {result.rows.slice(0, max).map((r, i) => (
            <tr key={i}>
              {result.columns.map((c) => (
                <td key={c}>{show(c, r[c])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
