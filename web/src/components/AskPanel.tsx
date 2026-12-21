import { useState } from "react";
import { project } from "../project";
import { AiUnavailable, askForSql, explainResult, type SqlAnswer } from "../lib/ai";
import { isSafeSelect, runQuery, type QueryResult } from "../lib/duck";
import { Card, ResultChart } from "./ui";

interface Turn {
  question: string;
  answer?: SqlAnswer;
  result?: QueryResult;
  insight?: string | null;
  error?: string;
}

export function AskPanel() {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);

  async function ask(q: string) {
    if (!q.trim() || busy) return;
    setBusy(true);
    setQuestion("");
    const turn: Turn = { question: q };
    setTurns((t) => [turn, ...t]);
    const update = (patch: Partial<Turn>) =>
      setTurns((t) => t.map((x) => (x === turn ? Object.assign(turn, patch) && { ...turn } : x)));
    try {
      const answer = await askForSql(q);
      if (!isSafeSelect(answer.sql)) throw new Error("The generated query was not a read-only SELECT, so it was not run.");
      const result = await runQuery(project.tables, answer.sql);
      update({ answer, result });
      if (answer.source === "ai") update({ insight: await explainResult(q, answer.sql, result) });
    } catch (e) {
      update({
        error:
          e instanceof AiUnavailable
            ? "The AI endpoint isn't configured on this deployment. Try one of the example questions, which run in demo mode."
            : String((e as Error).message ?? e),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ask">
      <Card title="Ask the data" subtitle="Plain-English questions become SQL that runs in your browser. The SQL is always shown.">
        <form
          className="ask-form"
          onSubmit={(e) => {
            e.preventDefault();
            ask(question);
          }}
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={project.examples[0]?.q ?? "Ask a question about the data"}
            maxLength={300}
          />
          <button disabled={busy}>{busy ? "Thinking…" : "Ask"}</button>
        </form>
        <div className="chips">
          {project.examples.map((e) => (
            <button key={e.q} className="chip" onClick={() => ask(e.q)} disabled={busy}>
              {e.q}
            </button>
          ))}
        </div>
      </Card>

      {turns.map((t, i) => (
        <Card key={turns.length - i} title={t.answer?.title ?? t.question} subtitle={t.answer ? `“${t.question}”` : undefined} wide>
          {t.error && <div className="error">{t.error}</div>}
          {!t.error && !t.result && <div className="loading">Writing SQL…</div>}
          {t.result && <ResultChart result={t.result} spec={t.answer?.chart} />}
          {t.insight && <p className="insight">{t.insight}</p>}
          {t.answer && (
            <details>
              <summary>
                SQL {t.answer.source === "demo" ? "(demo mode: pre-written)" : "(written by AI)"}
              </summary>
              <pre>{t.answer.sql}</pre>
              {t.answer.explanation && <p className="sub">{t.answer.explanation}</p>}
            </details>
          )}
        </Card>
      ))}
    </div>
  );
}
