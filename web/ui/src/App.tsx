import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Beaker,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  Cpu,
  Database,
  FlaskConical,
  FolderOpen,
  Gauge,
  LoaderCircle,
  Play,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Square,
  TerminalSquare,
  TriangleAlert,
  X,
} from "lucide-react";
import { api } from "./api";
import type { Checkpoint, Health, Job, Preset, Run } from "./types";

const jobs: { id: Job; label: string; caption: string; icon: typeof FlaskConical }[] = [
  { id: "train", label: "Training", caption: "Latih model baru", icon: FlaskConical },
  { id: "eval", label: "Evaluasi", caption: "Ukur checkpoint", icon: Gauge },
  { id: "predict", label: "Prediksi", caption: "Jalankan inferensi", icon: Sparkles },
];

const activeStatuses = new Set(["queued", "running"]);

function formatTime(value: string) {
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function shortId(value: string) {
  return value.slice(0, 8).toUpperCase();
}

function StatusBadge({ status }: { status: Run["status"] }) {
  const labels: Record<Run["status"], string> = {
    queued: "Dalam antrean",
    running: "Berjalan",
    succeeded: "Berhasil",
    failed: "Gagal",
    cancelled: "Dibatalkan",
    interrupted: "Terhenti",
  };
  return (
    <span className={`status-badge status-${status}`}>
      {activeStatuses.has(status) && <span className="status-pulse" />}
      {labels[status]}
    </span>
  );
}

function progressLabel(run: Run) {
  if (run.job !== "train") return "—";
  return `${run.progress.epoch}/${run.progress.total_epochs} epoch`;
}

function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [preset, setPreset] = useState<Preset | null>(null);
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [activeSection, setActiveSection] = useState(() => window.location.hash || "#overview");
  const [job, setJob] = useState<Job>("train");
  const [checkpointPath, setCheckpointPath] = useState("");
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [logText, setLogText] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const error = actionError || connectionError;

  const refresh = useCallback(async (options: { refreshCatalog?: boolean; clearError?: boolean } = {}) => {
    try {
      const [nextHealth, nextRuns] = await Promise.all([api.health(), api.runs()]);
      setHealth(nextHealth);
      setRuns(nextRuns);
      setSelectedRunId((current) => current ?? nextRuns.find((run) => activeStatuses.has(run.status))?.run_id ?? null);
      setConnectionError("");
      if (options.refreshCatalog) {
        const [nextPresets, nextCheckpoints] = await Promise.all([api.presets(), api.checkpoints()]);
        setPreset(nextPresets[0] ?? null);
        setCheckpoints(nextCheckpoints);
      }
      if (options.clearError) setActionError("");
    } catch (reason) {
      setConnectionError(reason instanceof Error ? reason.message : "Tidak dapat menghubungi backend kMoL.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh({ refreshCatalog: true });
    const timer = window.setInterval(() => void refresh(), 2500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const updateActiveSection = () => setActiveSection(window.location.hash || "#overview");
    window.addEventListener("hashchange", updateActiveSection);
    return () => window.removeEventListener("hashchange", updateActiveSection);
  }, []);

  const selectedRun = useMemo(
    () => runs.find((run) => run.run_id === selectedRunId) ?? null,
    [runs, selectedRunId],
  );
  const runningRun = runs.find((run) => activeStatuses.has(run.status));
  const canChooseCheckpoint = job !== "train";

  useEffect(() => {
    setLogText("");
    if (!selectedRunId) return;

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
  }, [selectedRunId, refresh]);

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
    setActionError("");
    try {
      await api.cancel(selectedRun.run_id);
      await refresh();
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "Run tidak dapat dibatalkan.");
    }
  }

  const canStart = Boolean(
    !loading &&
      !runningRun &&
      health?.dataset_ready &&
      preset &&
      (!canChooseCheckpoint || checkpointPath) &&
      !busy,
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="kMoL Studio beranda">
          <span className="brand-mark">
            <Beaker size={21} strokeWidth={2.2} />
          </span>
          <span className="brand-copy">
            <strong>kMoL</strong>
            <small>STUDIO</small>
          </span>
        </a>

        <div className="workspace-switch" role="group" aria-label="Workspace aktif">
          <span className="workspace-avatar">K</span>
          <span className="workspace-name">
            <strong>Local workspace</strong>
            <small>Personal environment</small>
          </span>
        </div>

        <p className="nav-label">WORKSPACE</p>
        <nav className="side-nav" aria-label="Navigasi utama">
          <a className={`nav-item ${activeSection === "#overview" ? "active" : ""}`} href="#overview" aria-current={activeSection === "#overview" ? "location" : undefined}>
            <Activity size={17} /> Overview
          </a>
          <a className={`nav-item ${activeSection === "#experiments" ? "active" : ""}`} href="#experiments" aria-current={activeSection === "#experiments" ? "location" : undefined}>
            <FlaskConical size={17} /> Eksperimen
            <span className="nav-count">{runs.length}</span>
          </a>
          <a className={`nav-item ${activeSection === "#datasets" ? "active" : ""}`} href="#datasets" aria-current={activeSection === "#datasets" ? "location" : undefined}>
            <Database size={17} /> Dataset
          </a>
          <a className={`nav-item ${activeSection === "#federated" ? "active" : ""}`} href="#federated" aria-current={activeSection === "#federated" ? "location" : undefined}>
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
            <CircleHelp size={17} /> Dokumentasi
            <ArrowUpRight size={14} className="external-icon" />
          </a>
          <div className="sidebar-version">kMoL 1.1.9.3 <span>·</span> CPU runtime</div>
        </div>
      </aside>

      <main className="main-area" id="overview">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>Overview</strong></div>
          <div className="topbar-actions">
            <span className="local-indicator"><span /> LOCAL ONLY</span>
            <button className="icon-button" title="Muat ulang status" onClick={() => void refresh({ refreshCatalog: true, clearError: true })}>
              <RefreshCw size={16} />
            </button>
            <span className="user-avatar">A</span>
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line" /> DRUG DISCOVERY WORKSPACE</div>
              <h1>Selamat datang di <span>kMoL Studio</span></h1>
              <p className="welcome-subtitle">Rancang eksperimen, jalankan model, dan pantau hasilnya dalam satu tempat.</p>
            </div>
            <div className="date-chip"><Clock3 size={15} /> {new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" })}</div>
          </section>

          {error && (
            <div className="alert alert-error" role="alert">
              <TriangleAlert size={18} />
              <span>{error}</span>
              <button className="icon-button alert-close" onClick={() => { setActionError(""); setConnectionError(""); }} aria-label="Tutup pesan"><X size={15} /></button>
            </div>
          )}

          <section className="stats-grid" aria-label="Status lingkungan">
            <div className="stat-card">
              <div className="stat-top"><span className="stat-icon icon-lilac"><Server size={18} /></span><span className="stat-kicker">RUNTIME</span></div>
              <div className="stat-value">{health?.status === "ok" ? "Siap digunakan" : loading ? "Memeriksa..." : "Tidak terhubung"}</div>
              <div className="stat-foot"><span className={`tiny-dot ${health?.status === "ok" ? "dot-green" : "dot-amber"}`} /> API lokal · port 8010</div>
            </div>
            <div className="stat-card" id="datasets">
              <div className="stat-top"><span className="stat-icon icon-mint"><Database size={18} /></span><span className="stat-kicker">DATASET AKTIF</span></div>
              <div className="stat-value">{health?.dataset_ready ? "Tox21 mini" : "Belum disiapkan"}</div>
              <div className="stat-foot"><span className={`tiny-dot ${health?.dataset_ready ? "dot-green" : "dot-amber"}`} /> {health?.dataset_ready ? "64 sampel · 12 target" : "Siapkan dataset smoke test"}</div>
            </div>
            <div className="stat-card" id="federated">
              <div className="stat-top"><span className="stat-icon icon-blue"><Radio size={18} /></span><span className="stat-kicker">MiLa FEDERATED</span></div>
              <div className="stat-value">{health?.mila.available ? "Server aktif" : "Tidak aktif"}</div>
              <div className="stat-foot"><span className={`tiny-dot ${health?.mila.available ? "dot-green" : "dot-slate"}`} /> {health?.mila.target ?? "mila-server:8024"}</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span className="stat-icon icon-peach"><Cpu size={18} /></span><span className="stat-kicker">EKSPERIMEN</span></div>
              <div className="stat-value">{runs.length} <span className="value-unit">run</span></div>
              <div className="stat-foot"><span className="tiny-dot dot-slate" /> {runningRun ? "1 eksperimen sedang berjalan" : "Tidak ada proses aktif"}</div>
            </div>
          </section>

          <div className="content-grid">
            <section className="panel experiment-panel" id="experiments">
              <div className="panel-heading">
                <div>
                  <div className="section-eyebrow">MULAI DARI SINI</div>
                  <h2>Eksperimen baru</h2>
                  <p>Pilih alur kerja untuk menjalankan model kMoL.</p>
                </div>
                <span className="step-pill"><Sparkles size={13} /> QUICK START</span>
              </div>

              <div className="field-label">JENIS EKSPERIMEN</div>
              <div className="job-options" role="group" aria-label="Jenis eksperimen">
                {jobs.map((option) => {
                  const Icon = option.icon;
                  return (
                    <button
                      key={option.id}
                      className={`job-option ${job === option.id ? "selected" : ""}`}
                      onClick={() => setJob(option.id)}
                      aria-pressed={job === option.id}
                    >
                      <span className="job-icon"><Icon size={18} /></span>
                      <span className="job-copy"><strong>{option.label}</strong><small>{option.caption}</small></span>
                      {job === option.id && <span className="job-check"><Check size={12} /></span>}
                    </button>
                  );
                })}
              </div>

              <div className="form-row">
                <label className="form-field">
                  <span className="field-label">PRESET KONFIGURASI</span>
                  <span className="select-wrap">
                    <select value={preset?.id ?? ""} disabled aria-label="Preset konfigurasi">
                      {preset && <option value={preset.id}>{preset.name}</option>}
                    </select>
                    <ChevronDown size={15} />
                  </span>
                </label>
                {canChooseCheckpoint ? (
                  <label className="form-field">
                    <span className="field-label">CHECKPOINT MODEL</span>
                    <span className="select-wrap">
                      <select value={checkpointPath} onChange={(event) => setCheckpointPath(event.target.value)}>
                        <option value="">Pilih checkpoint .pt</option>
                        {checkpoints.map((checkpoint) => (
                          <option key={checkpoint.path} value={checkpoint.path}>{checkpoint.name}</option>
                        ))}
                      </select>
                      <ChevronDown size={15} />
                    </span>
                  </label>
                ) : (
                  <div className="form-field dataset-summary">
                    <span className="field-label">DATASET</span>
                    <div className="dataset-value"><FolderOpen size={16} /> data/datasets/tox21_mini.csv</div>
                  </div>
                )}
              </div>

              <div className="preset-note">
                <span className="note-icon"><Sparkles size={15} /></span>
                <span><strong>Tox21 CPU smoke test</strong><small>64 sampel · 12 target · 2 epoch · berjalan di CPU</small></span>
                <span className="note-tag">RINGAN</span>
              </div>

              <div className="experiment-footer">
                <span className="resource-note"><ShieldCheck size={14} /> Data tidak meninggalkan mesin ini</span>
                <button className="primary-button" disabled={!canStart} onClick={() => void startRun()}>
                  {busy ? <LoaderCircle size={16} className="spin" /> : <Play size={15} fill="currentColor" />}
                  {busy ? "Memulai..." : `Jalankan ${jobs.find((item) => item.id === job)?.label ?? "run"}`}
                  <ArrowDownRight size={15} />
                </button>
              </div>
              {!health?.dataset_ready && !loading && (
                <div className="dataset-hint">
                  <TriangleAlert size={15} />
                  Dataset belum ada. Jalankan <code>scripts\create_tox21_smoke_dataset.py</code> sesuai README.
                </div>
              )}
              {canChooseCheckpoint && checkpoints.length === 0 && (
                <div className="dataset-hint checkpoint-hint">
                  <CircleHelp size={15} /> Belum ada checkpoint. Jalankan training terlebih dahulu.
                </div>
              )}
            </section>

            <section className="panel runtime-panel">
              <div className="panel-heading compact-heading">
                <div>
                  <div className="section-eyebrow">ENVIRONMENT</div>
                  <h2>Runtime lokal</h2>
                  <p>Komponen yang tersedia di workspace ini.</p>
                </div>
                <span className="runtime-chip"><span className="status-pulse" /> LIVE</span>
              </div>
              <div className="runtime-list">
                <div className="runtime-row">
                  <span className="runtime-row-icon runtime-purple"><Server size={16} /></span>
                  <span className="runtime-row-copy"><strong>kMoL API</strong><small>127.0.0.1:8010</small></span>
                  <span className={`runtime-state ${health?.status === "ok" ? "state-ok" : ""}`}><span />{health?.status === "ok" ? "Online" : "Checking"}</span>
                </div>
                <div className="runtime-row">
                  <span className="runtime-row-icon runtime-cyan"><Radio size={16} /></span>
                  <span className="runtime-row-copy"><strong>MiLa gRPC</strong><small>127.0.0.1:8024</small></span>
                  <span className={`runtime-state ${health?.mila.available ? "state-ok" : "state-idle"}`}><span />{health?.mila.available ? "Online" : "Idle"}</span>
                </div>
                <div className="runtime-row">
                  <span className="runtime-row-icon runtime-orange"><Cpu size={16} /></span>
                  <span className="runtime-row-copy"><strong>Compute</strong><small>PyTorch · CPU</small></span>
                  <span className="runtime-state state-idle"><span />Ready</span>
                </div>
              </div>
              <div className="runtime-foot"><ShieldCheck size={14} /> Hanya dapat diakses dari komputer ini</div>
            </section>
          </div>

          <section className="panel runs-panel">
            <div className="runs-heading">
              <div>
                <div className="section-eyebrow">AKTIVITAS WORKSPACE</div>
                <h2>Eksperimen terbaru <span className="runs-count">{runs.length}</span></h2>
              </div>
              <button className="text-button" onClick={() => void refresh({ refreshCatalog: true, clearError: true })}><RefreshCw size={14} /> Refresh</button>
            </div>

            <div className="runs-table-wrap">
              <table className="runs-table">
                <thead>
                  <tr><th>EKSPERIMEN</th><th>PRESET</th><th>STATUS</th><th>PROGRESS</th><th>WAKTU MULAI</th><th /></tr>
                </thead>
                <tbody>
                  {runs.length === 0 ? (
                    <tr><td className="empty-row" colSpan={6}><span className="empty-icon"><FlaskConical size={19} /></span><strong>Belum ada eksperimen</strong><small>Run pertama Anda akan muncul di sini.</small></td></tr>
                  ) : runs.map((run) => (
                    <tr
                      key={run.run_id}
                      className={`run-row ${selectedRunId === run.run_id ? "run-selected" : ""}`}
                      tabIndex={0}
                      aria-selected={selectedRunId === run.run_id}
                      onClick={() => setSelectedRunId(run.run_id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          setSelectedRunId(run.run_id);
                        }
                      }}
                    >
                      <td><span className={`run-type-icon type-${run.job}`}><FlaskConical size={15} /></span><span className="run-name"><strong>{run.job[0].toUpperCase() + run.job.slice(1)} Tox21</strong><small>RUN-{shortId(run.run_id)}</small></span></td>
                      <td><span className="preset-cell">Tox21 CPU mini</span></td>
                      <td><StatusBadge status={run.status} /></td>
                      <td>
                        {run.job === "train" ? (
                          <span className="progress-cell">
                            <span className="progress-track"><i style={{ width: `${run.status === "succeeded" ? 100 : Math.min(100, run.progress.epoch / Math.max(1, run.progress.total_epochs) * 100)}%` }} /></span>
                            <small>{progressLabel(run)}</small>
                          </span>
                        ) : <small className="progress-not-applicable">{progressLabel(run)}</small>}
                      </td>
                      <td className="time-cell">{formatTime(run.created_at)}</td>
                      <td><ArrowUpRight size={15} className="row-arrow" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedRun && (
              <div className="run-detail">
                <div className="detail-heading">
                  <div className="detail-title">
                    <span className="terminal-icon"><TerminalSquare size={16} /></span>
                    <div><strong>Log eksperimen</strong><small>RUN-{shortId(selectedRun.run_id)} · {selectedRun.job}</small></div>
                  </div>
                  <div className="detail-actions">
                    {activeStatuses.has(selectedRun.status) && (
                      <button className="cancel-button" onClick={() => void cancelRun()}><Square size={12} fill="currentColor" /> Batalkan run</button>
                    )}
                    <StatusBadge status={selectedRun.status} />
                  </div>
                </div>
                <pre className="log-console" aria-live="polite">
                  {logText || (activeStatuses.has(selectedRun.status) ? "Menunggu output eksperimen..." : "Log kosong.")}
                  {activeStatuses.has(selectedRun.status) && <span className="cursor-block"> </span>}
                </pre>
                <div className="detail-foot">
                  <span><span className="console-dot" /> {activeStatuses.has(selectedRun.status) ? "LIVE OUTPUT" : "RUN OUTPUT"}</span>
                  <span>{selectedRun.job === "train" ? progressLabel(selectedRun) : "Progres epoch tidak berlaku"}</span>
                </div>
              </div>
            )}
          </section>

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
