// Client side of "Ask the data": question -> SQL (server calls Claude) ->
// run in DuckDB-WASM -> chart -> one-paragraph insight (server again).
import { project, schemaForPrompt } from "../project";
import type { QueryResult } from "./duck";

export interface ChartSpec {
  type: "bar" | "line" | "table";
  x?: string;
  y?: string[];
}
export interface SqlAnswer {
  sql: string;
  title: string;
  chart: ChartSpec;
  explanation?: string;
  source: "ai" | "demo";
}

export class AiUnavailable extends Error {}

async function post(body: unknown) {
  const res = await fetch("/api/ask", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 501 || res.status === 404) throw new AiUnavailable("AI endpoint not configured");
  if (!res.ok) throw new Error((await res.text()) || `AI request failed (${res.status})`);
  return res.json();
}

export async function askForSql(question: string): Promise<SqlAnswer> {
  const demo = project.examples.find((e) => e.q.toLowerCase() === question.trim().toLowerCase());
  try {
    const out = await post({ mode: "sql", question, schema: schemaForPrompt(), context: project.aiContext });
    return { ...out, source: "ai" };
  } catch (e) {
    // Demo mode: the example questions ship with hand-written SQL, so the
    // panel still works on a static host with no API key.
    if (demo) return { sql: demo.sql, title: demo.q, chart: demo.chart, source: "demo" };
    throw e;
  }
}

export async function explainResult(question: string, sql: string, result: QueryResult): Promise<string | null> {
  try {
    const out = await post({
      mode: "insight",
      question,
      sql,
      columns: result.columns,
      rows: result.rows.slice(0, 40),
      context: project.aiContext,
    });
    return out.insight ?? null;
  } catch {
    return null;
  }
}
