import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Beaker,
  CircleHelp,
  Database,
  FlaskConical,
  Radio,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
  X,
} from "lucide-react";
import { api } from "./api";
import { DatasetPage, ExperimentsPage, FederatedPage, OverviewPage } from "./pages";
import type { Checkpoint, DatasetInfo, Health, Job, Preset, Run } from "./types";

const sections = ["overview", "experiments", "datasets", "federated"] as const;
type Section = (typeof sections)[number];

const sectionTitles: Record<Section, string> = {
  overview: "Overview",
  experiments: "Eksperimen",
  datasets: "Dataset",
  federated: "Federated learning",
};

const sectionDescriptions: Record<Section, string> = {
  overview: "Ringkasan status workspace dan langkah berikutnya.",
  experiments: "Konfigurasi training, evaluasi, prediksi, dan pantau riwayat run.",
  datasets: "Periksa kesiapan dan skema dataset yang digunakan preset aktif.",
  federated: "Pantau konektivitas MiLa dan ikuti alur federated learning lokal.",
};

const activeStatuses = new Set(["queued", "running"]);

function sectionFromHash(): Section {
  const section = window.location.hash.slice(1);
  return sections.find((candidate) => candidate === section) ?? "overview";
}

function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [dataset, setDataset] = useState<DatasetInfo | null>(null);
  const [preset, setPreset] = useState<Preset | null>(null);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [activeSection, setActiveSection] = useState<Section>(sectionFromHash);
  const [job, setJob] = useState<Job>("train");
  const [checkpointPath, setCheckpointPath] = useState("");
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [logText, setLogText] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [actionError, setActionError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const error = actionError || connectionError;

  const refresh = useCallback(async (options: { refreshCatalog?: boolean; clearError?: boolean } = {}) => {
    if (options.refreshCatalog) setCatalogLoading(true);
    try {
      const [nextHealth, nextRuns] = await Promise.all([api.health(), api.runs()]);
      setHealth(nextHealth);
      setRuns(nextRuns);
      setSelectedRunId((current) => current ?? nextRuns.find((run) => activeStatuses.has(run.status))?.run_id ?? null);
      setConnectionError("");
      if (options.refreshCatalog) {
        const [nextPresets, nextCheckpoints, nextDataset] = await Promise.all([
          api.presets(),
          api.checkpoints(),
          api.dataset(),
        ]);
        setPreset(nextPresets[0] ?? null);
        setCheckpoints(nextCheckpoints);
        setDataset(nextDataset);
      }
      if (options.clearError) setActionError("");
    } catch (reason) {
      setConnectionError(reason instanceof Error ? reason.message : "Tidak dapat menghubungi backend kMoL.");
    } finally {
      setLoading(false);
      if (options.refreshCatalog) setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh({ refreshCatalog: true });
    const timer = window.setInterval(() => void refresh(), 2500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const updateActiveSection = () => setActiveSection(sectionFromHash());
    window.addEventListener("hashchange", updateActiveSection);
    return () => window.removeEventListener("hashchange", updateActiveSection);
  }, []);

  const selectedRun = useMemo(
    () => runs.find((run) => run.run_id === selectedRunId) ?? null,
    [runs, selectedRunId],
  );
  const runningRun = runs.find((run) => activeStatuses.has(run.status));
  const canChooseCheckpoint = job !== "train";
  const canStart = Boolean(
    !loading &&
      health?.status === "ok" &&
      dataset?.status === "ready" &&
      preset &&
      (!canChooseCheckpoint || checkpointPath) &&
      !runningRun &&
      !busy,
  );

  useEffect(() => {
    setLogText("");
    if (activeSection !== "experiments" || !selectedRunId) return;

    const source = new EventSource(`/api/runs/${selectedRunId}/events`);
    source.addEventListener("log", (event) => {
      const payload = JSON.parse((event as MessageEvent<string>).data) as { text: string };
      setLogText((current) => (current + payload.text).slice(-60000));
    });
    source.addEventListener("status", () => {
      source.close();
      void refresh({ refreshCatalog: true });
    });
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) source.close();
    };
    return () => source.close();
  }, [activeSection, selectedRunId, refresh]);

  async function startRun() {
    setBusy(true);
    setActionError("");
    try {
      const run = await api.start(job, canChooseCheckpoint ? checkpointPath : undefined);
      setSelectedRunId(run.run_id);
      setLogText("");
      await refresh();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Eksperimen tidak dapat dimulai.");
    } finally {
      setBusy(false);
    }
  }

  async function cancelRun() {
    if (!selectedRun) return;
    setCancelBusy(true);
    setActionError("");
    try {
      await api.cancel(selectedRun.run_id);
      await refresh();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Run tidak dapat dibatalkan.");
    } finally {
      setCancelBusy(false);
    }
  }

  function navigate(section: Section) {
    window.location.hash = section;
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#overview" aria-label="kMoL Studio beranda" onClick={() => setActiveSection("overview")}>
          <span className="brand-mark"><Beaker size={21} strokeWidth={2.2} /></span>
          <span className="brand-copy"><strong>kMoL</strong><small>STUDIO</small></span>
        </a>

        <div className="workspace-switch" role="group" aria-label="Workspace aktif">
          <span className="workspace-avatar">K</span>
          <span className="workspace-name"><strong>Local workspace</strong><small>Personal environment</small></span>
        </div>

        <p className="nav-label">WORKSPACE</p>
        <nav className="side-nav" aria-label="Navigasi utama">
          <a className={`nav-item ${activeSection === "overview" ? "active" : ""}`} href="#overview" aria-current={activeSection === "overview" ? "page" : undefined}>
            <Activity size={17} /> Overview
          </a>
          <a className={`nav-item ${activeSection === "experiments" ? "active" : ""}`} href="#experiments" aria-current={activeSection === "experiments" ? "page" : undefined}>
            <FlaskConical size={17} /> Eksperimen <span className="nav-count">{runs.length}</span>
          </a>
          <a className={`nav-item ${activeSection === "datasets" ? "active" : ""}`} href="#datasets" aria-current={activeSection === "datasets" ? "page" : undefined}>
            <Database size={17} /> Dataset
          </a>
          <a className={`nav-item ${activeSection === "federated" ? "active" : ""}`} href="#federated" aria-current={activeSection === "federated" ? "page" : undefined}>
            <Radio size={17} /> Federated learning
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="privacy-card">
            <span className="privacy-icon"><ShieldCheck size={17} /></span>
            <strong>Data tetap lokal</strong>
            <p>Eksperimen dan dataset berjalan di mesin Anda.</p>
          </div>
          <a className="nav-item help-link" href="https://github.com/RadenAaKoesoemaWijaya/kmol" target="_blank" rel="noreferrer">
            <CircleHelp size={17} /> Dokumentasi <ArrowUpRight size={14} className="external-icon" />
          </a>
          <div className="sidebar-version">kMoL 1.1.9.3 <span>·</span> CPU runtime</div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{sectionTitles[activeSection]}</strong></div>
          <div className="topbar-actions">
            <span className="local-indicator"><span /> LOCAL ONLY</span>
            <button className="icon-button" title="Muat ulang status" aria-label="Muat ulang status" onClick={() => void refresh({ refreshCatalog: true, clearError: true })}>
              <RefreshCw size={16} />
            </button>
            <span className="user-avatar">A</span>
          </div>
        </header>

        <div className="page-content">
          {error && <div className="alert alert-error" role="alert"><TriangleAlert size={18} /><span>{error}</span><button className="icon-button alert-close" onClick={() => { setActionError(""); setConnectionError(""); }} aria-label="Tutup pesan"><X size={15} /></button></div>}

          <section className="page-intro">
            <div className="eyebrow"><span className="eyebrow-line" /> kMoL LOCAL WORKSPACE</div>
            <h1>{sectionTitles[activeSection]}</h1>
            <p className="welcome-subtitle">{sectionDescriptions[activeSection]}</p>
          </section>

          {activeSection === "overview" && <OverviewPage health={health} dataset={dataset} runs={runs} onNavigate={navigate} />}
          {activeSection === "experiments" && (
            <ExperimentsPage
              preset={preset}
              dataset={dataset}
              checkpoints={checkpoints}
              runs={runs}
              job={job}
              checkpointPath={checkpointPath}
              selectedRun={selectedRun}
              selectedRunId={selectedRunId}
              logText={logText}
              busy={busy}
              cancelBusy={cancelBusy}
              canStart={canStart}
              onJobChange={setJob}
              onCheckpointChange={setCheckpointPath}
              onStart={() => void startRun()}
              onRefresh={() => void refresh({ refreshCatalog: true, clearError: true })}
              onRunSelect={setSelectedRunId}
              onCancel={() => void cancelRun()}
            />
          )}
          {activeSection === "datasets" && <DatasetPage dataset={dataset} refreshing={catalogLoading} onRefresh={() => void refresh({ refreshCatalog: true, clearError: true })} />}
          {activeSection === "federated" && <FederatedPage health={health} />}

          <footer className="page-footer">
            <span>kMoL Studio <span className="footer-dot">·</span> Local machine learning workspace</span>
            <span><span className="footer-heart">✦</span> Dirancang untuk eksplorasi yang aman</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default App;
