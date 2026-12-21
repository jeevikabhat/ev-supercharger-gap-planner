import type { ChartSpec } from "./ai";

export interface ColumnDef {
  name: string;
  type: string;
  desc: string;
}
export interface TableDef {
  name: string;
  file: string;
  description: string;
  columns: ColumnDef[];
}
export interface Example {
  q: string;
  sql: string;
  chart: ChartSpec;
}
export interface ProjectDef {
  eyebrow: string;
  title: string;
  tagline: string;
  accent: string;
  footer: string;
  aiContext: string;
  tables: TableDef[];
  examples: Example[];
}

export function describeSchema(tables: TableDef[]): string {
  return tables
    .map((t) => `${t.name} -- ${t.description}\n` + t.columns.map((c) => `  ${c.name} ${c.type} -- ${c.desc}`).join("\n"))
    .join("\n\n");
}
