// Serverless endpoint (Vercel Function, Node.js runtime) that keeps the Anthropic API key
// on the server. Two modes:
//   mode "sql"     -> { sql, title, chart, explanation }   (text-to-SQL)
//   mode "insight" -> { insight }                          (explain a result)
// Set ANTHROPIC_API_KEY in Vercel project settings (and in .env for `npm run dev`).
// Put a monthly spend limit on the key: this endpoint is public.

import Anthropic from "@anthropic-ai/sdk";

// Node.js runtime (Vercel's default): the Anthropic SDK pulls in modules the
// Edge runtime cannot load. Exporting POST makes Vercel pass a web Request.
const MODEL = "claude-haiku-5-5";
let client: Anthropic | null = null;
const MAX_QUESTION = 300;
const hits = new Map<string, { n: number; t: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || now - h.t > 60_000) {
    hits.set(ip, { n: 1, t: now });
    return false;
  }
  h.n += 1;
  return h.n > 12; // 12 requests per minute per IP, per warm instance
}

// Haiku 5.5 thinks before answering and those tokens count toward max_tokens,
// so the limit leaves room for thinking; effort "low" keeps it short and cheap.
async function claude(system: string, user: string, maxTokens = 4000): Promise<string> {
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    output_config: { effort: "low" },
    system,
    messages: [{ role: "user", content: user }],
  });
  if (msg.stop_reason === "refusal") throw new Error("The model declined to answer this question");
  if (msg.stop_reason === "max_tokens") throw new Error("The answer was cut off - try a simpler question");
  return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function extractJson(text: string) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return JSON.parse(text.slice(start, end + 1));
}

export async function POST(req: Request): Promise<Response> {
  if (!process.env.ANTHROPIC_API_KEY) return json({ error: "AI not configured" }, 501);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (rateLimited(ip)) return json({ error: "Too many questions - try again in a minute" }, 429);

  const body = (await req.json()) as Record<string, unknown>;
  try {
    if (body.mode === "sql") {
      const question = String(body.question ?? "").slice(0, MAX_QUESTION);
      const system = `You write DuckDB SQL for an analytics dashboard.
${String(body.context ?? "")}

Tables:
${String(body.schema ?? "")}

Rules:
- One read-only SELECT (or WITH ... SELECT). No semicolons, no DDL, no PRAGMA.
- Use only the tables and columns listed. Round numbers sensibly. LIMIT 50 unless the user asks for more.
- Pick a chart: "bar" for categories, "line" for time series (x must be a date or month column), "table" otherwise.
- If the question cannot be answered from these tables, return SQL that shows the closest useful view and say so in explanation.
Reply with JSON only:
{"sql": "...", "title": "short chart title", "chart": {"type": "bar|line|table", "x": "column", "y": ["column", ...]}, "explanation": "one sentence on what the query does"}`;
      const out = extractJson(await claude(system, question));
      return json(out);
    }
    if (body.mode === "insight") {
      const system = `You are a concise business analyst. ${String(body.context ?? "")}
Given a question, the SQL that answered it and the result rows, write 2-3 sentences: the direct answer with the key numbers, then one implication for the business. Do not invent numbers that are not in the rows. Plain text, no markdown.`;
      const user = `Question: ${String(body.question ?? "").slice(0, MAX_QUESTION)}
SQL: ${String(body.sql ?? "")}
Columns: ${JSON.stringify(body.columns)}
Rows (first 40): ${JSON.stringify(body.rows).slice(0, 12000)}`;
      return json({ insight: (await claude(system, user, 2000)).trim() });
    }
    return json({ error: "unknown mode" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 502);
  }
}
