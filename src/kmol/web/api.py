import asyncio
import csv
import json
import os
import re
import sqlite3
import subprocess
import sys
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Literal, Optional

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel


REPO_ROOT = Path(os.environ.get("KMOL_REPO_ROOT", Path.cwd())).resolve()
DATA_ROOT = Path(os.environ.get("KMOL_DATA_DIR", REPO_ROOT / "data")).resolve()
PRESET_NAME = "tox21_low_hw"
ACTIVE_STATUSES = ("queued", "running")
EPOCH_PATTERN = re.compile(r"Epoch\s+(\d+)")
ANSI_ESCAPE_PATTERN = re.compile(r"\x1b\[[0-?]*[ -/]*[@-~]")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _is_within(path: Path, parent: Path) -> bool:
    try:
        path.relative_to(parent)
        return True
    except ValueError:
        return False


class RunRequest(BaseModel):
    job: Literal["train", "eval", "predict"]
    preset: Literal["tox21_low_hw"] = PRESET_NAME
    checkpoint_path: Optional[str] = None


class RunManager:
    def __init__(
        self,
        repo_root: Path = REPO_ROOT,
        data_root: Path = DATA_ROOT,
        command_prefix=None,
    ):
        self.repo_root = Path(repo_root).resolve()
        self.data_root = Path(data_root).resolve()
        self.database_path = self.data_root / "logs" / "webui" / "runs.sqlite3"
        self.log_directory = self.data_root / "logs" / "webui" / "runs"
        self.config_directory = self.data_root / "logs" / "webui" / "configs"
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self.log_directory.mkdir(parents=True, exist_ok=True)
        self.config_directory.mkdir(parents=True, exist_ok=True)
        self.command_prefix = command_prefix or [sys.executable, "-m", "kmol.run"]
        self._lock = threading.Lock()
        self._processes: Dict[str, subprocess.Popen] = {}
        self._cancelled = set()
        self._worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="kmol-run")
        self._initialize_database()

    @contextmanager
    def _connect(self):
        connection = sqlite3.connect(self.database_path, timeout=30)
        connection.row_factory = sqlite3.Row
        try:
            yield connection
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            connection.close()

    def _initialize_database(self):
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS runs (
                    run_id TEXT PRIMARY KEY,
                    job TEXT NOT NULL,
                    preset TEXT NOT NULL,
                    status TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    started_at TEXT,
                    ended_at TEXT,
                    return_code INTEGER,
                    epoch INTEGER NOT NULL DEFAULT 0,
                    total_epochs INTEGER NOT NULL,
                    config_path TEXT NOT NULL,
                    checkpoint_path TEXT,
                    log_path TEXT NOT NULL
                )
                """
            )
            connection.execute(
                "UPDATE runs SET status = 'interrupted', ended_at = ? WHERE status IN ('queued', 'running')",
                (_now(),),
            )

    def _load_preset(self):
        preset_path = self.repo_root / "data" / "configs" / "model" / (PRESET_NAME + ".json")
        if not preset_path.is_file():
            raise RuntimeError("The bundled tox21_low_hw preset is missing.")
        with preset_path.open(encoding="utf-8") as source:
            return json.load(source)

    def dataset_info(self):
        config = self._load_preset()
        loader = config.get("loader", {})
        configured_path = loader.get("input_path")
        if not configured_path:
            raise ValueError("The bundled preset does not define a dataset path.")

        dataset_path = Path(configured_path)
        if not dataset_path.is_absolute():
            dataset_path = self.repo_root / dataset_path
        dataset_path = dataset_path.resolve()
        if not _is_within(dataset_path, self.data_root):
            raise ValueError("The selected preset dataset must be inside the data directory.")

        try:
            display_path = dataset_path.relative_to(self.repo_root).as_posix()
        except ValueError:
            display_path = "data/" + dataset_path.relative_to(self.data_root).as_posix()

        input_columns = loader.get("input_column_names", [])
        target_columns = loader.get("target_column_names", [])
        metadata = {
            "name": dataset_path.stem.replace("_", " ").title(),
            "path": display_path,
            "status": "missing",
            "sample_count": None,
            "columns": [],
            "input_columns": input_columns,
            "target_columns": target_columns,
            "size_bytes": None,
            "modified_at": None,
            "error": "Dataset belum tersedia.",
        }
        if not dataset_path.is_file():
            return metadata

        stat = dataset_path.stat()
        metadata["size_bytes"] = stat.st_size
        metadata["modified_at"] = datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat()
        try:
            with dataset_path.open(encoding="utf-8-sig", newline="") as source:
                reader = csv.reader(source)
                columns = next(reader, [])
                missing_columns = [
                    column for column in input_columns + target_columns if column not in columns
                ]
                if missing_columns:
                    metadata["status"] = "invalid"
                    metadata["columns"] = columns
                    metadata["error"] = "Kolom yang diwajibkan preset tidak ada: {}.".format(
                        ", ".join(missing_columns)
                    )
                    return metadata
                sample_count = 0
                for row in reader:
                    if not row or not any(value.strip() for value in row):
                        continue
                    if len(row) != len(columns):
                        metadata["status"] = "invalid"
                        metadata["columns"] = columns
                        metadata["error"] = "Jumlah kolom pada baris data tidak sesuai dengan header CSV."
                        return metadata
                    sample_count += 1
        except (csv.Error, UnicodeDecodeError) as error:
            metadata["status"] = "invalid"
            metadata["error"] = "CSV dataset tidak dapat dibaca: {}".format(error)
            return metadata

        if sample_count == 0:
            metadata["status"] = "invalid"
            metadata["columns"] = columns
            metadata["sample_count"] = 0
            metadata["error"] = "CSV tidak berisi baris data."
            return metadata

        metadata["status"] = "ready"
        metadata["sample_count"] = sample_count
        metadata["columns"] = columns
        metadata["error"] = None
        return metadata

    def _validate_dataset(self, config):
        input_path = Path(config["loader"]["input_path"])
        if not input_path.is_absolute():
            input_path = self.repo_root / input_path
        resolved = input_path.resolve()
        if not _is_within(resolved, self.data_root):
            raise ValueError("The selected preset dataset must be inside the data directory.")
        if not resolved.is_file():
            raise ValueError(
                "Tox21 smoke dataset is missing. Create it with "
                "'py -3 scripts\\create_tox21_smoke_dataset.py data\\datasets.zip "
                "data\\datasets\\tox21_mini.csv'."
            )

    def _validate_checkpoint(self, checkpoint_path):
        if not checkpoint_path:
            raise ValueError("Select a checkpoint for evaluation or prediction.")
        candidate = Path(checkpoint_path)
        if not candidate.is_absolute():
            candidate = self.repo_root / candidate
        resolved = candidate.resolve()
        if not _is_within(resolved, self.data_root):
            raise ValueError("Checkpoint files must be inside the data directory.")
        if not resolved.is_file() or resolved.suffix != ".pt":
            raise ValueError("The selected checkpoint must be an existing .pt file.")
        return str(resolved)

    def create_run(self, job: str, preset: str = PRESET_NAME, checkpoint_path=None):
        if job not in ("train", "eval", "predict"):
            raise ValueError("Unsupported job.")
        if preset != PRESET_NAME:
            raise ValueError("Unsupported preset.")

        config = self._load_preset()
        self._validate_dataset(config)
        if job in ("eval", "predict"):
            config["checkpoint_path"] = self._validate_checkpoint(checkpoint_path)
        elif checkpoint_path:
            raise ValueError("Training does not accept a checkpoint.")

        run_id = uuid.uuid4().hex
        config_path = self.config_directory / (run_id + ".json")
        log_path = self.log_directory / (run_id + ".log")
        config_path.write_text(json.dumps(config, indent=2), encoding="utf-8")
        with log_path.open("w", encoding="utf-8") as log_file:
            log_file.write("Starting {} with preset {}.\n".format(job, preset))

        with self._lock:
            with self._connect() as connection:
                active = connection.execute(
                    "SELECT run_id FROM runs WHERE status IN ('queued', 'running') LIMIT 1"
                ).fetchone()
                if active:
                    config_path.unlink(missing_ok=True)
                    log_path.unlink(missing_ok=True)
                    raise RuntimeError("Another experiment is already running.")
                connection.execute(
                    """
                    INSERT INTO runs (
                        run_id, job, preset, status, created_at, total_epochs,
                        config_path, checkpoint_path, log_path
                    ) VALUES (?, ?, ?, 'queued', ?, ?, ?, ?, ?)
                    """,
                    (
                        run_id,
                        job,
                        preset,
                        _now(),
                        int(config.get("epochs", 1)),
                        str(config_path),
                        config.get("checkpoint_path"),
                        str(log_path),
                    ),
                )
            self._worker.submit(self._execute, run_id, job, config_path, log_path)
        return self.get_run(run_id)

    def _update(self, run_id, **values):
        if not values:
            return
        columns = ", ".join("{} = ?".format(key) for key in values)
        with self._connect() as connection:
            connection.execute(
                "UPDATE runs SET {} WHERE run_id = ?".format(columns),
                list(values.values()) + [run_id],
            )

    def _execute(self, run_id, job, config_path, log_path):
        with self._lock:
            if run_id in self._cancelled:
                self._update(run_id, status="cancelled", ended_at=_now())
                self._cancelled.discard(run_id)
                return
            self._update(run_id, status="running", started_at=_now())

        environment = os.environ.copy()
        environment["PYTHONUNBUFFERED"] = "1"
        command = self.command_prefix + [job, str(config_path)]
        return_code = None
        try:
            process = subprocess.Popen(
                command,
                cwd=self.repo_root,
                env=environment,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
                bufsize=1,
            )
            with self._lock:
                self._processes[run_id] = process
                if run_id in self._cancelled:
                    process.terminate()
            with log_path.open("a", encoding="utf-8") as log_file:
                for line in process.stdout:
                    line = ANSI_ESCAPE_PATTERN.sub("", line)
                    log_file.write(line)
                    log_file.flush()
                    match = EPOCH_PATTERN.search(line)
                    if match:
                        self._update(run_id, epoch=int(match.group(1)))
            return_code = process.wait()
        except Exception as error:
            with log_path.open("a", encoding="utf-8") as log_file:
                log_file.write("\nWeb runner error: {}\n".format(error))
            return_code = -1
        finally:
            with self._lock:
                self._processes.pop(run_id, None)
                cancelled = run_id in self._cancelled
                self._cancelled.discard(run_id)
            status = "cancelled" if cancelled else ("succeeded" if return_code == 0 else "failed")
            self._update(run_id, status=status, return_code=return_code, ended_at=_now())

    def cancel(self, run_id):
        run = self.get_run(run_id)
        if run["status"] not in ACTIVE_STATUSES:
            raise ValueError("Only queued or running experiments can be cancelled.")
        with self._lock:
            self._cancelled.add(run_id)
            process = self._processes.get(run_id)
            if process is not None:
                process.terminate()
            elif run["status"] == "queued":
                self._update(run_id, status="cancelled", ended_at=_now())
                self._cancelled.discard(run_id)
        return self.get_run(run_id)

    @staticmethod
    def _serialize_run(row):
        run = dict(row)
        run["log_path"] = None
        run["config_path"] = None
        run["progress"] = {
            "epoch": run.pop("epoch"),
            "total_epochs": run.pop("total_epochs"),
        }
        return run

    def get_run(self, run_id):
        with self._connect() as connection:
            row = connection.execute("SELECT * FROM runs WHERE run_id = ?", (run_id,)).fetchone()
        if row is None:
            raise KeyError(run_id)
        return self._serialize_run(row)

    def list_runs(self):
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM runs ORDER BY created_at DESC LIMIT 50"
            ).fetchall()
        return [self._serialize_run(row) for row in rows]

    def read_log(self, run_id, offset=0):
        run = self.get_run(run_id)
        path = self.log_directory / (run_id + ".log")
        with path.open("rb") as log_file:
            log_file.seek(max(0, offset))
            content = log_file.read()
            next_offset = log_file.tell()
        return run, content, next_offset


manager = RunManager()
app = FastAPI(title="kMoL Local", version="1.0.0")


@app.get("/api/health")
def health():
    target = os.environ.get("KMOL_MILA_TARGET", "mila-server:8024")
    host, _, port = target.rpartition(":")
    mila_available = False
    try:
        import socket

        with socket.create_connection((host or "127.0.0.1", int(port or "8024")), timeout=0.5):
            mila_available = True
    except OSError:
        pass
    dataset_path = DATA_ROOT / "datasets" / "tox21_mini.csv"
    return {
        "status": "ok",
        "dataset_ready": dataset_path.is_file(),
        "mila": {"available": mila_available, "target": target},
    }


@app.get("/api/presets")
def presets():
    return [
        {
            "id": PRESET_NAME,
            "name": "Tox21 · CPU smoke test",
            "description": "Training CPU kecil dengan 64 sampel; cocok untuk mencoba alur UI.",
            "epochs": 2,
            "dataset": "data/datasets/tox21_mini.csv",
        }
    ]


@app.get("/api/dataset")
def dataset_info():
    try:
        return manager.dataset_info()
    except (RuntimeError, ValueError) as error:
        raise HTTPException(status_code=500, detail=str(error))


@app.get("/api/checkpoints")
def checkpoints():
    checkpoint_root = DATA_ROOT / "logs"
    if not checkpoint_root.is_dir():
        return []
    files = sorted(
        checkpoint_root.rglob("*.pt"),
        key=lambda path: path.stat().st_mtime,
        reverse=True,
    )[:100]
    return [
        {
            "path": str(path.resolve()),
            "name": str(path.relative_to(REPO_ROOT)),
            "modified_at": datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).isoformat(),
        }
        for path in files
        if _is_within(path.resolve(), DATA_ROOT)
    ]


@app.get("/api/runs")
def list_runs():
    return manager.list_runs()


@app.post("/api/runs", status_code=202)
def create_run(request: RunRequest):
    try:
        return manager.create_run(request.job, request.preset, request.checkpoint_path)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
    except RuntimeError as error:
        raise HTTPException(status_code=409, detail=str(error))


@app.get("/api/runs/{run_id}")
def get_run(run_id: str):
    try:
        return manager.get_run(run_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Run not found.")


@app.post("/api/runs/{run_id}/cancel")
def cancel_run(run_id: str):
    try:
        return manager.cancel(run_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Run not found.")
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error))


@app.get("/api/runs/{run_id}/events")
async def run_events(run_id: str, offset: int = 0):
    try:
        manager.get_run(run_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Run not found.")

    async def stream():
        position = max(0, offset)
        while True:
            run, content, position = manager.read_log(run_id, position)
            if content:
                yield "event: log\ndata: {}\n\n".format(
                    json.dumps({"text": content.decode("utf-8", errors="replace"), "offset": position})
                )
            if run["status"] not in ACTIVE_STATUSES and not content:
                yield "event: status\ndata: {}\n\n".format(json.dumps(run))
                break
            await asyncio.sleep(0.5)

    return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


static_directory = Path(os.environ.get("KMOL_WEB_STATIC_DIR", Path(__file__).parent / "static"))
if static_directory.is_dir():
    app.mount("/", StaticFiles(directory=static_directory, html=True), name="web")
