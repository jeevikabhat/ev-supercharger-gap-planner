import { useEffect, useState } from "react";
import { project } from "./project";
import { AskPanel } from "./components/AskPanel";
import { Dashboard } from "./Dashboard";
import { Method } from "./Method";

type Tab = "dashboard" | "ask" | "method";
interface Meta {
  source: "sample" | "real" | "estimates";
  built_at: string;
  notes?: string;
}

export default function App() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const [meta, setMeta] = useState<Meta | null>(null);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/meta.json`)
      .then((r) => r.json())
      .then(setMeta)
      .catch(() => setMeta(null));
    document.documentElement.style.setProperty("--accent", project.accent);
    document.title = project.title;
  }, []);

  return (
    <div className="app">
      <header>
        <div>
          <div className="eyebrow">{project.eyebrow}</div>
          <h1>{project.title}</h1>
          <p className="tagline">{project.tagline}</p>
        </div>
        <nav>
          {(["dashboard", "ask", "method"] as Tab[]).map((t) => (
            <button key={t} className={tab === t ? "active" : ""} onClick={() => setTab(t)}>
              {t === "dashboard" ? "Dashboard" : t === "ask" ? "Ask the data ✦" : "How it works"}
            </button>
          ))}
        </nav>
      </header>
      {meta?.source === "sample" && (
        <div className="banner">
          Showing a generated sample dataset. Run the pipeline with <code>--real</code> to load the public data. {meta.notes}
        </div>
      )}
      {meta?.source === "estimates" && meta.notes && <div className="banner">{meta.notes}</div>}
      <main>
        {tab === "dashboard" && <Dashboard />}
        {tab === "ask" && <AskPanel />}
        {tab === "method" && <Method />}
      </main>
      <footer>
        {project.footer} · Data built {meta?.built_at ?? "–"} · DuckDB-WASM + React
      </footer>
    </div>
  );
}
