// DuckDB running in the browser (WebAssembly). Every number on the dashboard
// and every AI answer is a SQL query against these in-memory tables, so the
// site needs no database server.
import * as duckdb from "@duckdb/duckdb-wasm";
// Self-hosted WASM bundles (no CDN dependency at runtime)
import mvpWasm from "@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url";
import mvpWorker from "@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url";
import ehWasm from "@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url";
import ehWorker from "@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url";
import type { TableDef } from "./projectTypes";

export type Row = Record<string, string | number | boolean | null>;
export interface QueryResult {
  columns: string[];
  rows: Row[];
}

let dbPromise: Promise<duckdb.AsyncDuckDBConnection> | null = null;

async function init(tables: TableDef[]): Promise<duckdb.AsyncDuckDBConnection> {
  const bundle = await duckdb.selectBundle({
    mvp: { mainModule: mvpWasm, mainWorker: mvpWorker },
    eh: { mainModule: ehWasm, mainWorker: ehWorker },
  });
  const worker = new Worker(bundle.mainWorker!);
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);
  // SUM() of integers returns HUGEINT/DECIMAL; return plain JS numbers instead
  await db.open({ query: { castBigIntToDouble: true, castDecimalToDouble: true } });
  const conn = await db.connect();

  // Data files are Arrow IPC streams: loading them needs no DuckDB extension
  // download, so the site works on any static host.
  const base = import.meta.env.BASE_URL;
  const buffers = await Promise.all(
    tables.map(async (t) => {
      const res = await fetch(`${base}data/${t.file}`);
      if (!res.ok) throw new Error(`Could not load data/${t.file} (${res.status})`);
      return new Uint8Array(await res.arrayBuffer());
    })
  );
  for (let i = 0; i < tables.length; i++) {
    await conn.insertArrowFromIPCStream(buffers[i], { name: tables[i].name, create: true });
  }
  return conn;
}

export function getDb(tables: TableDef[]) {
  if (!dbPromise) dbPromise = init(tables);
  return dbPromise;
}

function clean(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "bigint") return Number(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") return String(v);
  return v as string | number | boolean;
}

export async function runQuery(tables: TableDef[], sql: string): Promise<QueryResult> {
  const conn = await getDb(tables);
  const table = await conn.query(sql);
  const columns = table.schema.fields.map((f) => f.name);
  const rows = table.toArray().map((r) => {
    const obj = r.toJSON() as Record<string, unknown>;
    const out: Row = {};
    for (const c of columns) {
      const field = table.schema.fields.find((f) => f.name === c);
      let v = obj[c];
      // DuckDB DATE columns arrive as epoch-day or epoch-ms numbers
      if (field && String(field.type).startsWith("Date") && typeof v === "number") {
        v = new Date(v > 1e11 ? v : v * 86400000);
      }
      out[c] = clean(v);
    }
    return out;
  });
  return { columns, rows };
}

// Read-only guard for AI-written SQL. Tables live in browser memory, so the
// worst case is a broken query, but we still only allow single SELECTs.
const BLOCKED = /\b(insert|update|delete|drop|alter|create|attach|detach|copy|install|load|pragma|export|import|call|set)\b/i;
export function isSafeSelect(sql: string): boolean {
  const s = sql.trim().replace(/;\s*$/, "");
  return /^(select|with)\b/i.test(s) && !s.includes(";") && !BLOCKED.test(s);
}
