import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CircleHelp,
  Cpu,
  Database,
  FileCheck2,
  FlaskConical,
  FolderOpen,
  Gauge,
  Play,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Square,
  TerminalSquare,
  TriangleAlert,
} from "lucide-react";
import type { Checkpoint, DatasetInfo, Health, Job, Preset, Run, RunStatus } from "./types";

const jobs: { id: Job; label: string; caption: string; icon: typeof FlaskConical }[] = [
  { id: "train", label: "Training", caption: "Latih model baru", icon: FlaskConical },
  { id: "eval", label: "Evaluasi", caption: "Ukur checkpoint", icon: Gauge },
  { id: "predict", label: "Prediksi", caption: "Jalankan inferensi", icon: Sparkles },
];

const activeStatuses = new Set<RunStatus>(["queued", "running"]);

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

function StatusBadge({ status }: { status: RunStatus }) {
  const labels: Record<RunStatus, string> = {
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
  return run.job === "train" ? `${run.progress.epoch}/${run.progress.total_epochs} epoch` : "—";
}

function formatCount(value: number | null | undefined) {
  return value == null ? "—" : new Intl.NumberFormat("id-ID").format(value);
}

interface OverviewPageProps {
  health: Health | null;
  dataset: DatasetInfo | null;
  runs: Run[];
  onNavigate: (section: "experiments" | "datasets" | "federated") => void;
}

export function OverviewPage({ health, dataset, runs, onNavigate }: OverviewPageProps) {
  const activeRuns = runs.filter((run) => activeStatuses.has(run.status));
  const runtimeReady = health?.status === "ok";
  const datasetReady = dataset?.status === "ready";
  const milaReachable = health?.mila.available === true;

  return (
    <>
      <section className="stats-grid" aria-label="Ringkasan workspace">
        <div className="stat-card">
          <div className="stat-top"><span className="stat-icon icon-lilac"><Server size={18} /></span><span className="stat-kicker">API LOKAL</span></div>
          <div className="stat-value">{runtimeReady ? "Siap digunakan" : health ? "Tidak terhubung" : "Memeriksa..."}</div>
          <div className="stat-foot"><span className={`tiny-dot ${runtimeReady ? "dot-green" : "dot-amber"}`} /> kMoL API · port 8010</div>
        </div>
        <div className="stat-card">
          <div className="stat-top"><span className="stat-icon icon-mint"><Database size={18} /></span><span className="stat-kicker">DATASET AKTIF</span></div>
          <div className="stat-value">{dataset?.name ?? (health?.dataset_ready ? "Memuat metadata..." : "Belum disiapkan")}</div>
          <div className="stat-foot"><span className={`tiny-dot ${datasetReady ? "dot-green" : "dot-amber"}`} /> {datasetReady ? `${formatCount(dataset?.sample_count)} sampel · ${dataset?.target_columns.length ?? 0} target` : "Periksa kesiapan dataset"}</div>
        </div>
        <div className="stat-card">
          <div className="stat-top"><span className="stat-icon icon-blue"><Radio size={18} /></span><span className="stat-kicker">MiLa gRPC</span></div>
          <div className="stat-value">{milaReachable ? "Terjangkau" : health ? "Tidak terjangkau" : "Memeriksa..."}</div>
          <div className="stat-foot"><span className={`tiny-dot ${milaReachable ? "dot-green" : "dot-slate"}`} /> {health?.mila.target ?? "mila-server:8024"}</div>
        </div>
        <div className="stat-card">
          <div className="stat-top"><span className="stat-icon icon-peach"><FlaskConical size={18} /></span><span className="stat-kicker">EKSPERIMEN</span></div>
          <div className="stat-value">{runs.length} <span className="value-unit">run</span></div>
          <div className="stat-foot"><span className={`tiny-dot ${activeRuns.length ? "dot-green" : "dot-slate"}`} /> {activeRuns.length ? `${activeRuns.length} proses aktif` : "Tidak ada proses aktif"}</div>
        </div>
      </section>

      <div className="content-grid">
        <section className="panel launch-card">
          <div className="section-eyebrow">LANGKAH BERIKUTNYA</div>
          <h2>Jalankan alur machine learning</h2>
          <p>Pilih training untuk membuat checkpoint, lalu gunakan checkpoint itu untuk evaluasi atau prediksi.</p>
          <div className="launch-actions">
            <button className="primary-button" onClick={() => onNavigate("experiments")}><Play size={14} fill="currentColor" /> Buka eksperimen</button>
            <button className="secondary-button" onClick={() => onNavigate("datasets")}><Database size={14} /> Periksa dataset</button>
          </div>
          {!datasetReady && <p className="dataset-hint"><TriangleAlert size={15} /> Dataset belum siap; training akan tersedia setelah dataset valid.</p>}
        </section>

        <section className="panel runtime-panel">
          <div className="panel-heading compact-heading">
            <div><div className="section-eyebrow">ENVIRONMENT</div><h2>Runtime lokal</h2><p>Status konektivitas komponen.</p></div>
            <span className={`runtime-chip ${runtimeReady ? "" : "runtime-chip-idle"}`}>{runtimeReady ? "API ONLINE" : "API OFFLINE"}</span>
          </div>
          <div className="runtime-list">
            <div className="runtime-row">
              <span className="runtime-row-icon runtime-purple"><Server size={16} /></span>
              <span className="runtime-row-copy"><strong>kMoL API</strong><small>127.0.0.1:8010</small></span>
              <span className={`runtime-state ${runtimeReady ? "state-ok" : "state-idle"}`}><span />{runtimeReady ? "Online" : "Offline"}</span>
            </div>
            <div className="runtime-row">
              <span className="runtime-row-icon runtime-cyan"><Radio size={16} /></span>
              <span className="runtime-row-copy"><strong>MiLa gRPC</strong><small>{health?.mila.target ?? "mila-server:8024"}</small></span>
              <span className={`runtime-state ${milaReachable ? "state-ok" : "state-idle"}`}><span />{milaReachable ? "Terjangkau" : "Tidak terjangkau"}</span>
            </div>
          </div>
          <div className="runtime-foot"><ShieldCheck size={14} /> Layanan hanya dipublikasikan ke mesin lokal.</div>
        </section>
      </div>

      <RecentRuns runs={runs.slice(0, 5)} onNavigate={() => onNavigate("experiments")} />
    </>
  );
}

function RecentRuns({ runs, onNavigate }: { runs: Run[]; onNavigate: () => void }) {
  return (
    <section className="panel runs-panel">
      <div className="runs-heading">
        <div><div className="section-eyebrow">AKTIVITAS WORKSPACE</div><h2>Eksperimen terbaru <span className="runs-count">{runs.length}</span></h2></div>
        <button className="text-button" onClick={onNavigate}>Lihat semua <ArrowUpRight size={14} /></button>
      </div>
      <div className="runs-table-wrap">
        <table className="runs-table">
          <thead><tr><th>EKSPERIMEN</th><th>STATUS</th><th>PROGRES</th><th>WAKTU MULAI</th></tr></thead>
          <tbody>
            {runs.length === 0 ? (
              <tr><td className="empty-row" colSpan={4}><span className="empty-icon"><FlaskConical size={19} /></span><strong>Belum ada eksperimen</strong><small>Run pertama Anda akan muncul di sini.</small></td></tr>
            ) : runs.map((run) => (
              <tr key={run.run_id}>
                <td><span className="run-name"><strong>{run.job.toUpperCase()} · {shortId(run.run_id)}</strong><small>{run.preset}</small></span></td>
                <td><StatusBadge status={run.status} /></td>
                <td><small className="progress-not-applicable">{progressLabel(run)}</small></td>
                <td className="time-cell">{formatTime(run.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

interface ExperimentsPageProps {
  preset: Preset | null;
  dataset: DatasetInfo | null;
  checkpoints: Checkpoint[];
  runs: Run[];
  job: Job;
  checkpointPath: string;
  selectedRun: Run | null;
  selectedRunId: string | null;
  logText: string;
  busy: boolean;
  cancelBusy: boolean;
  canStart: boolean;
  onJobChange: (job: Job) => void;
  onCheckpointChange: (path: string) => void;
  onStart: () => void;
  onRefresh: () => void;
  onRunSelect: (runId: string) => void;
  onCancel: () => void;
}

export function ExperimentsPage(props: ExperimentsPageProps) {
  const [jobFilter, setJobFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const filteredRuns = props.runs.filter((run) =>
    (jobFilter === "all" || run.job === jobFilter) &&
    (statusFilter === "all" || run.status === statusFilter),
  );
  const canChooseCheckpoint = props.job !== "train";

  return (
    <>
      <section className="panel experiment-panel">
        <div className="panel-heading">
          <div><div className="section-eyebrow">WORKFLOW YANG DIDUKUNG</div><h2>Konfigurasi eksperimen</h2><p>Jalankan satu eksperimen lokal dalam satu waktu.</p></div>
          <span className="step-pill"><Sparkles size={13} /> kMoL CLI</span>
        </div>
        <div className="field-label">JENIS EKSPERIMEN</div>
        <div className="job-options" role="group" aria-label="Jenis eksperimen">
          {jobs.map((option) => {
            const Icon = option.icon;
            return (
              <button key={option.id} className={`job-option ${props.job === option.id ? "selected" : ""}`} onClick={() => props.onJobChange(option.id)} aria-pressed={props.job === option.id}>
                <span className="job-icon"><Icon size={18} /></span>
                <span className="job-copy"><strong>{option.label}</strong><small>{option.caption}</small></span>
                {props.job === option.id && <span className="job-check"><Check size={12} /></span>}
              </button>
            );
          })}
        </div>
        <div className="form-row">
          <label className="form-field">
            <span className="field-label">PRESET KONFIGURASI</span>
            <span className="select-wrap">
              <select value={props.preset?.id ?? ""} disabled aria-label="Preset konfigurasi">
                {props.preset && <option value={props.preset.id}>{props.preset.name}</option>}
              </select><ChevronDown size={15} />
            </span>
          </label>
          {canChooseCheckpoint ? (
            <label className="form-field">
              <span className="field-label">CHECKPOINT MODEL</span>
              <span className="select-wrap">
                <select value={props.checkpointPath} onChange={(event) => props.onCheckpointChange(event.target.value)} aria-label="Checkpoint model">
                  <option value="">Pilih checkpoint .pt</option>
                  {props.checkpoints.map((checkpoint) => <option key={checkpoint.path} value={checkpoint.path}>{checkpoint.name}</option>)}
                </select><ChevronDown size={15} />
              </span>
            </label>
          ) : (
            <div className="form-field">
              <span className="field-label">DATASET PRESET</span>
              <div className="dataset-value"><FolderOpen size={16} /> {props.dataset?.path ?? "Memuat dataset..."}</div>
            </div>
          )}
        </div>
        {canChooseCheckpoint && props.checkpoints.length === 0 && <p className="dataset-hint checkpoint-hint"><CircleHelp size={15} /> Belum ada checkpoint. Jalankan training terlebih dahulu.</p>}
        {props.dataset?.status !== "ready" && <p className="dataset-hint"><TriangleAlert size={15} /> Dataset belum valid. Periksa halaman Dataset sebelum memulai.</p>}
        <div className="preset-note">
          <span className="note-icon"><Sparkles size={15} /></span>
          <span><strong>{props.preset?.name ?? "Memuat preset..."}</strong><small>{formatCount(props.dataset?.sample_count)} sampel · {props.dataset?.target_columns.length ?? 0} target · {props.preset?.epochs ?? "—"} epoch · CPU</small></span>
          <span className="note-tag">LOKAL</span>
        </div>
        <div className="experiment-footer">
          <span className="resource-note"><ShieldCheck size={14} /> Dataset dan run tetap lokal.</span>
          <button className="primary-button" disabled={!props.canStart} onClick={props.onStart}>
            {props.busy ? <RefreshCw size={15} className="spin" /> : <Play size={15} fill="currentColor" />}
            {props.busy ? "Memulai..." : `Jalankan ${jobs.find((item) => item.id === props.job)?.label ?? "run"}`}
          </button>
        </div>
      </section>

      <section className="panel runs-panel">
        <div className="runs-heading">
          <div><div className="section-eyebrow">RIWAYAT DAN LOG</div><h2>Eksperimen <span className="runs-count">{props.runs.length}</span></h2></div>
          <button className="text-button" onClick={props.onRefresh}><RefreshCw size={14} /> Refresh</button>
        </div>
        <div className="filter-row">
          <label><span>Jenis</span><select value={jobFilter} onChange={(event) => setJobFilter(event.target.value)}><option value="all">Semua jenis</option>{jobs.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
          <label><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Semua status</option><option value="queued">Dalam antrean</option><option value="running">Berjalan</option><option value="succeeded">Berhasil</option><option value="failed">Gagal</option><option value="cancelled">Dibatalkan</option><option value="interrupted">Terhenti</option></select></label>
          <span className="filter-result">{filteredRuns.length} hasil</span>
        </div>
        <div className="runs-table-wrap">
          <table className="runs-table">
            <thead><tr><th>EKSPERIMEN</th><th>PRESET</th><th>STATUS</th><th>PROGRES</th><th>WAKTU MULAI</th><th /></tr></thead>
            <tbody>
              {filteredRuns.length === 0 ? (
                <tr><td className="empty-row" colSpan={6}><span className="empty-icon"><FlaskConical size={19} /></span><strong>{props.runs.length ? "Tidak ada run yang cocok" : "Belum ada eksperimen"}</strong><small>{props.runs.length ? "Ubah filter untuk melihat run lain." : "Mulai training untuk membuat run pertama."}</small></td></tr>
              ) : filteredRuns.map((run) => (
                <tr key={run.run_id} className={`run-row ${props.selectedRunId === run.run_id ? "run-selected" : ""}`} tabIndex={0} aria-selected={props.selectedRunId === run.run_id} onClick={() => props.onRunSelect(run.run_id)} onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    props.onRunSelect(run.run_id);
                  }
                }}>
                  <td><span className={`run-type-icon type-${run.job}`}><FlaskConical size={15} /></span><span className="run-name"><strong>{run.job[0].toUpperCase() + run.job.slice(1)} · {shortId(run.run_id)}</strong><small>RUN-{shortId(run.run_id)}</small></span></td>
                  <td><span className="preset-cell">{run.preset}</span></td>
                  <td><StatusBadge status={run.status} /></td>
                  <td>{run.job === "train" ? <span className="progress-cell"><span className="progress-track"><i style={{ width: `${run.status === "succeeded" ? 100 : Math.min(100, run.progress.epoch / Math.max(1, run.progress.total_epochs) * 100)}%` }} /></span><small>{progressLabel(run)}</small></span> : <small className="progress-not-applicable">{progressLabel(run)}</small>}</td>
                  <td className="time-cell">{formatTime(run.created_at)}</td>
                  <td><ArrowUpRight size={15} className="row-arrow" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {props.selectedRun && (
          <div className="run-detail">
            <div className="detail-heading">
              <div className="detail-title"><span className="terminal-icon"><TerminalSquare size={16} /></span><div><strong>Log eksperimen</strong><small>RUN-{shortId(props.selectedRun.run_id)} · {props.selectedRun.job}</small></div></div>
              <div className="detail-actions">
                {activeStatuses.has(props.selectedRun.status) && <button className="cancel-button" disabled={props.cancelBusy} onClick={props.onCancel}><Square size={12} fill="currentColor" /> {props.cancelBusy ? "Membatalkan..." : "Batalkan run"}</button>}
                <StatusBadge status={props.selectedRun.status} />
              </div>
            </div>
            <pre className="log-console" aria-live="polite">{props.logText || (activeStatuses.has(props.selectedRun.status) ? "Menunggu output eksperimen..." : "Log kosong.")}{activeStatuses.has(props.selectedRun.status) && <span className="cursor-block"> </span>}</pre>
            <div className="detail-foot"><span><span className="console-dot" /> {activeStatuses.has(props.selectedRun.status) ? "LIVE OUTPUT" : "RUN OUTPUT"}</span><span>{props.selectedRun.job === "train" ? progressLabel(props.selectedRun) : "Progres epoch tidak berlaku"}</span></div>
          </div>
        )}
      </section>
    </>
  );
}

export function DatasetPage({ dataset, refreshing, onRefresh }: { dataset: DatasetInfo | null; refreshing: boolean; onRefresh: () => void }) {
  const statusLabel = dataset?.status === "ready" ? "Siap digunakan" : dataset?.status === "invalid" ? "Perlu diperbaiki" : dataset?.status === "missing" ? "Belum tersedia" : "Memeriksa...";
  const statusClass = dataset?.status === "ready" ? "status-message-success" : dataset ? "status-message-error" : "";
  const statusDescription = dataset?.status === "ready"
    ? `CSV sesuai skema preset · ${formatCount(dataset.sample_count)} baris terbaca · ${dataset.target_columns.length} target.`
    : dataset?.error ?? "Metadata dataset sedang dimuat dari backend.";

  return (
    <>
      <section className={`status-message ${statusClass}`} role={dataset?.status === "invalid" ? "alert" : "status"}>
        <span className="status-message-icon">{dataset?.status === "ready" ? <FileCheck2 size={18} /> : <TriangleAlert size={18} />}</span>
        <span><strong>{statusLabel}</strong><small>{statusDescription}</small></span>
        <button className="text-button" onClick={onRefresh} disabled={refreshing}><RefreshCw size={14} className={refreshing ? "spin" : ""} /> Perbarui</button>
      </section>

      <div className="content-grid dataset-content-grid">
        <section className="panel dataset-panel">
          <div className="panel-heading">
            <div><div className="section-eyebrow">DATASET UNTUK PRESET AKTIF</div><h2>{dataset?.name ?? "Dataset Tox21 mini"}</h2><p>Dataset yang digunakan preset smoke test lokal.</p></div>
            <span className="stat-icon icon-mint"><Database size={18} /></span>
          </div>
          <dl className="dataset-meta-grid">
            <div><dt>Lokasi</dt><dd className="code-value">{dataset?.path ?? "—"}</dd></div>
            <div><dt>Baris data</dt><dd>{formatCount(dataset?.sample_count)}</dd></div>
            <div><dt>Kolom fitur</dt><dd>{dataset?.input_columns.length ?? "—"}</dd></div>
            <div><dt>Kolom target</dt><dd>{dataset?.target_columns.length ?? "—"}</dd></div>
            <div><dt>Ukuran file</dt><dd>{dataset?.size_bytes == null ? "—" : `${(dataset.size_bytes / 1024).toFixed(1)} KB`}</dd></div>
            <div><dt>Preset</dt><dd>tox21_low_hw</dd></div>
          </dl>
        </section>

        <section className="panel dataset-panel">
          <div className="panel-heading"><div><div className="section-eyebrow">SKEMA DATA</div><h2>Kolom fitur dan target</h2><p>Nama kolom diambil dari preset dan dibandingkan dengan CSV aktual.</p></div></div>
          <div className="column-group"><strong>Fitur input</strong><div className="chip-list">{dataset?.input_columns.map((column) => <span className="data-chip" key={column}>{column}</span>) ?? <span className="muted-copy">Metadata belum tersedia.</span>}</div></div>
          <div className="column-group"><strong>Target</strong><div className="chip-list">{dataset?.target_columns.map((column) => <span className="data-chip" key={column}>{column}</span>) ?? <span className="muted-copy">Metadata belum tersedia.</span>}</div></div>
          {dataset?.status === "invalid" && dataset.columns.length > 0 && <div className="column-group"><strong>Kolom ditemukan di CSV</strong><div className="chip-list">{dataset.columns.map((column) => <span className="data-chip data-chip-muted" key={column}>{column}</span>)}</div></div>}
        </section>
      </div>

      <section className="panel dataset-guidance">
        <div className="panel-heading"><div><div className="section-eyebrow">BATASAN SAAT INI</div><h2>Dataset preset bersifat read-only di UI</h2><p>Upload, pemilihan dataset lain, dan pengeditan skema belum didukung backend.</p></div><span className="stat-icon icon-blue"><ShieldCheck size={18} /></span></div>
        <div className="dataset-command">
          <span><strong>Siapkan dataset smoke test</strong><small>Jalankan dari root repositori jika file belum tersedia.</small></span>
          <code>py -3 scripts\create_tox21_smoke_dataset.py data\datasets.zip data\datasets\tox21_mini.csv</code>
        </div>
      </section>
    </>
  );
}

export function FederatedPage({ health }: { health: Health | null }) {
  const reachable = health?.mila.available === true;

  return (
    <>
      <section className={`federated-status ${reachable ? "federated-reachable" : ""}`}>
        <div className="stat-icon icon-blue"><Radio size={20} /></div>
        <div className="federated-status-copy"><div className="section-eyebrow">KONEKTIVITAS SERVICE MiLa</div><h2>{reachable ? "Endpoint gRPC dapat dijangkau" : health ? "Endpoint gRPC tidak dapat dijangkau" : "Memeriksa endpoint..."}</h2><p>{health?.mila.target ?? "mila-server:8024"} · pemeriksaan TCP dari API lokal</p></div>
        <span className={`status-badge ${reachable ? "status-succeeded" : "status-interrupted"}`}>{reachable ? "Terhubung" : "Tidak terhubung"}</span>
      </section>

      <section className="panel federated-workflow">
        <div className="panel-heading"><div><div className="section-eyebrow">WORKFLOW YANG DIDUKUNG</div><h2>Jalankan federated learning</h2><p>UI ini hanya memeriksa konektivitas; server dan client dikelola melalui Docker/CLI.</p></div><span className="stat-icon icon-lilac"><Cpu size={18} /></span></div>
        <ol className="workflow-steps">
          <li><span>1</span><div><strong>Pastikan server MiLa berjalan</strong><small>Gunakan service lokal yang dikelola Docker Compose.</small><code>docker compose up -d mila-server</code></div></li>
          <li><span>2</span><div><strong>Konfigurasikan client pada network yang sama</strong><small>Untuk client di container, target gRPC harus memakai nama service, bukan 127.0.0.1.</small><code>mila-server:8024</code></div></li>
          <li><span>3</span><div><strong>Jalankan client sesuai konfigurasi</strong><small>Contoh low-resource dan file konfigurasi client tersedia di dokumentasi repositori.</small><code>data/configs/mila/local_low_hw/</code></div></li>
        </ol>
        <div className="readonly-note"><CircleHelp size={16} /><span><strong>Belum ada kontrol FL dari browser.</strong> Mulai/hentikan ronde, status peserta, metrik agregasi, dan log federated tidak disediakan oleh API Web saat ini.</span></div>
        <a className="documentation-link" href="https://github.com/RadenAaKoesoemaWijaya/kmol#mode-ringan-lokal-pc-spek-rendah-docker-cpu-only" target="_blank" rel="noreferrer">Buka instruksi FL lengkap <ArrowUpRight size={14} /></a>
      </section>
    </>
  );
}
