import json
import sys
import time

import pytest

from fastapi.testclient import TestClient

from kmol.web import api
from kmol.web.api import RunManager


@pytest.fixture
def run_manager(tmp_path):
    repo_root = tmp_path
    data_root = repo_root / "data"
    preset_path = data_root / "configs" / "model" / "tox21_low_hw.json"
    preset_path.parent.mkdir(parents=True)
    (data_root / "datasets").mkdir()
    (data_root / "datasets" / "tox21_mini.csv").write_text("smiles,label\nCC,1\n", encoding="utf-8")
    preset_path.write_text(
        json.dumps(
            {
                "loader": {
                    "input_path": "data/datasets/tox21_mini.csv",
                    "input_column_names": ["smiles"],
                    "target_column_names": ["label"],
                },
                "epochs": 2,
                "output_path": "data/logs/test/",
            }
        ),
        encoding="utf-8",
    )
    manager = RunManager(
        repo_root=repo_root,
        data_root=data_root,
        command_prefix=[sys.executable, "-c", "print('Epoch 1 | worker complete')"],
    )
    yield manager
    manager._worker.shutdown(wait=True)


def test_run_executes_and_persists_logs_and_progress(run_manager):
    run = run_manager.create_run("train")
    deadline = time.monotonic() + 5

    while run["status"] in ("queued", "running") and time.monotonic() < deadline:
        time.sleep(0.05)
        run = run_manager.get_run(run["run_id"])

    assert run["status"] == "succeeded"
    assert run["return_code"] == 0
    assert run["progress"] == {"epoch": 1, "total_epochs": 2}
    _, log_content, _ = run_manager.read_log(run["run_id"])
    assert b"worker complete" in log_content


def test_run_logs_remove_terminal_color_codes(run_manager):
    run_manager.command_prefix = [
        sys.executable,
        "-c",
        "print('\\x1b[31mred\\x1b[0m')",
    ]
    run = run_manager.create_run("train")
    deadline = time.monotonic() + 5

    while run["status"] in ("queued", "running") and time.monotonic() < deadline:
        time.sleep(0.05)
        run = run_manager.get_run(run["run_id"])

    _, log_content, _ = run_manager.read_log(run["run_id"])
    assert run["status"] == "succeeded"
    assert b"\x1b" not in log_content
    assert b"red" in log_content


def test_list_runs_returns_serialized_records(run_manager):
    created = run_manager.create_run("train")

    [listed] = run_manager.list_runs()

    assert listed["run_id"] == created["run_id"]
    assert listed["progress"]["total_epochs"] == 2
    assert listed["progress"]["epoch"] in (0, 1)
    assert listed["config_path"] is None
    assert listed["log_path"] is None


def test_checkpoint_must_stay_inside_data_directory(run_manager, tmp_path):
    outside_checkpoint = tmp_path / "outside.pt"
    outside_checkpoint.write_bytes(b"not-a-checkpoint")

    with pytest.raises(ValueError, match="inside the data directory"):
        run_manager.create_run("eval", checkpoint_path=str(outside_checkpoint))


def test_api_exposes_the_supported_local_preset(monkeypatch, run_manager):
    monkeypatch.setattr(api, "manager", run_manager)

    response = TestClient(api.app).get("/api/presets")

    assert response.status_code == 200
    assert [preset["id"] for preset in response.json()] == ["tox21_low_hw"]


def test_api_reports_dataset_metadata(monkeypatch, run_manager):
    monkeypatch.setattr(api, "manager", run_manager)

    response = TestClient(api.app).get("/api/dataset")
    dataset = response.json()

    assert response.status_code == 200
    assert dataset["status"] == "ready"
    assert dataset["path"] == "data/datasets/tox21_mini.csv"
    assert dataset["sample_count"] == 1
    assert dataset["input_columns"] == ["smiles"]
    assert dataset["target_columns"] == ["label"]


def test_api_reports_missing_dataset(monkeypatch, run_manager):
    (run_manager.data_root / "datasets" / "tox21_mini.csv").unlink()
    monkeypatch.setattr(api, "manager", run_manager)

    response = TestClient(api.app).get("/api/dataset")

    assert response.status_code == 200
    assert response.json()["status"] == "missing"
    assert response.json()["sample_count"] is None


def test_api_reports_dataset_missing_required_columns(monkeypatch, run_manager):
    (run_manager.data_root / "datasets" / "tox21_mini.csv").write_text(
        "smiles,other\nCC,1\n", encoding="utf-8"
    )
    monkeypatch.setattr(api, "manager", run_manager)

    response = TestClient(api.app).get("/api/dataset")

    assert response.status_code == 200
    assert response.json()["status"] == "invalid"
    assert "label" in response.json()["error"]


def test_api_reports_dataset_with_inconsistent_row_width(monkeypatch, run_manager):
    (run_manager.data_root / "datasets" / "tox21_mini.csv").write_text(
        "smiles,label\nCC,1,extra\n", encoding="utf-8"
    )
    monkeypatch.setattr(api, "manager", run_manager)

    response = TestClient(api.app).get("/api/dataset")

    assert response.status_code == 200
    assert response.json()["status"] == "invalid"
    assert "jumlah kolom" in response.json()["error"].lower()


def test_api_reports_dataset_without_data_rows(monkeypatch, run_manager):
    (run_manager.data_root / "datasets" / "tox21_mini.csv").write_text(
        "smiles,label\n", encoding="utf-8"
    )
    monkeypatch.setattr(api, "manager", run_manager)

    response = TestClient(api.app).get("/api/dataset")

    assert response.status_code == 200
    assert response.json()["status"] == "invalid"
    assert response.json()["sample_count"] == 0


def test_api_rejects_dataset_outside_data_directory(monkeypatch, run_manager, tmp_path):
    outside_dataset = tmp_path / "outside.csv"
    outside_dataset.write_text("smiles,label\nCC,1\n", encoding="utf-8")
    preset_path = run_manager.repo_root / "data" / "configs" / "model" / "tox21_low_hw.json"
    config = json.loads(preset_path.read_text(encoding="utf-8"))
    config["loader"]["input_path"] = str(outside_dataset)
    preset_path.write_text(json.dumps(config), encoding="utf-8")
    monkeypatch.setattr(api, "manager", run_manager)

    response = TestClient(api.app).get("/api/dataset")

    assert response.status_code == 500
    assert "inside the data directory" in response.json()["detail"]


def test_api_rejects_jobs_outside_the_allowlist(monkeypatch, run_manager):
    monkeypatch.setattr(api, "manager", run_manager)

    response = TestClient(api.app).post("/api/runs", json={"job": "shell"})

    assert response.status_code == 422


def test_api_starts_run_and_streams_its_log(monkeypatch, run_manager):
    monkeypatch.setattr(api, "manager", run_manager)
    client = TestClient(api.app)

    response = client.post("/api/runs", json={"job": "train"})

    assert response.status_code == 202
    run_id = response.json()["run_id"]
    deadline = time.monotonic() + 5
    run = run_manager.get_run(run_id)
    while run["status"] in ("queued", "running") and time.monotonic() < deadline:
        time.sleep(0.05)
        run = run_manager.get_run(run_id)

    events = client.get("/api/runs/{}/events".format(run_id))
    assert run["status"] == "succeeded"
    assert "worker complete" in events.text
    assert "event: status" in events.text
