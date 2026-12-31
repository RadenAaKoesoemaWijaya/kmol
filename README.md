![](docs/logo.png)
--------------------------------------------------------------------------------

**kMoL** adalah library machine learning untuk *drug discovery* dan ilmu kehidupan (life sciences), dengan kemampuan **federated learning**.
Beberapa fiturnya: model prediksi berbasis graf kelas dunia, komponen AI yang bisa dijelaskan (*explainable AI*), dan *differential privacy* untuk melindungi data.
Library ini sudah diuji pada dataset berisi properti **ADME** (Absorption, Distribution, Metabolism, Excretion), toksisitas, dan nilai *binding affinity*.

Model dibangun menggunakan **PyTorch** dan **PyTorch Geometric**.

## Instalasi

kMoL bisa dipakai dengan dua cara: di dalam **conda virtual environment**, atau di dalam **container Docker**. Pilih saja yang paling cocok dengan kebutuhan Anda.

### Memakai conda virtual environment

Cocok jika Anda sudah punya conda, atau ingin mengutak-atik kode kMoL.
Script `scripts/install.sh` adalah bash script untuk Linux; di Windows jalankan lewat WSL atau Git Bash, atau langsung pakai instalasi Docker di bawah.

```bash
make create-env
conda activate kmol
```

Setelah itu perintah `kmol` bisa langsung dijalankan di shell yang sama, dan perubahan kode/config langsung terbaca.
Untuk penjelasan parameter, lihat bagian **"Cara pakai kMoL"** di bawah.

### Memakai container Docker (CUDA penuh)

Docker image akan dibuat berisi instalasi miniforge dan versi kMoL saat ini. Selain docker dan driver GPU yang berfungsi di host, image ini sudah self-contained dan bisa dipakai banyak pengguna.
Kekurangannya: kalau ingin mengubah kode, image harus di-build ulang setiap kali ada modifikasi. Untuk itu lebih efisien instal kMoL di virtual environment di host (lalu pindah ke Docker kalau perlu berbagi versi).

```bash
make build-docker
```

Setelah image jadi, jalankan kMoL dengan cara mengoper job/config ke perintah `docker run`:

```bash
# Perintah paling sederhana: menjalankan 'kmol {job} {path_to_config}' di dalam container
# (tag image elix-kmol:<versi> diambil dari `version` di setup.cfg oleh docker/build_docker.sh)
docker run --rm -ti --gpus=all -e KMOL_UID=$(id -u) -e KMOL_GID=$(id -g) -v ./data:/home/kmol/data elix-kmol:1.1.9.3 {job} {path_to_config}

# Tanpa parameter akan membuka interactive shell di environment yang sama,
# lalu perintah bisa dijalankan manual
docker run --rm -ti --gpus=all -e KMOL_UID=$(id -u) -e KMOL_GID=$(id -g) -v ./data:/home/kmol/data elix-kmol:1.1.9.3
```

> **Catatan:** file konfigurasi contoh dirancang untuk instalasi conda (mode development). Saat memakai image Docker, sesuaikan path di dalam config. Contoh: di `tox21.json`, nilai `"loader" > "input_path"` adalah `"data/datasets/tox21.csv"` — di container Docker path ini salah. Ganti menjadi `"/home/kmol/data/datasets/tox21.csv"` agar cocok dengan volume mount di perintah `docker run`.

### Mode Ringan Lokal (PC spek rendah / Docker CPU-only)

Untuk development lokal atau mesin dengan hardware terbatas (RAM kecil / memori Docker ≤ 4 GB, tanpa CUDA), kMoL menyediakan image CPU ringan (`elix-kmol:lite`) berbasis `python:3.9.17-slim`, `torch==1.13.1+cpu`, dan `torch-scatter==2.1.1+pt113cpu` (±434 MB terkompresi / ±1.99 GB di disk).
Dependensi opsional yang berat (`openbabel`, `prody`, `openfold`, `algos`, `dask`, `intDesc`, `boxsdk`) dilewati/dimuat secara lazy saat `KMOL_LITE=1`.

> **Catatan soal `localhost`:** kMoL menyediakan **Web UI lokal** di `http://localhost:8010`. UI mengendalikan job kMoL melalui API lokal; layanan Federated Learning MiLa memakai gRPC di `localhost:8024`. Docker Compose hanya memublikasikan kedua port ke loopback host. Jangan membuka layanan gRPC ke jaringan publik tanpa mengonfigurasi TLS dan kontrol akses.

#### Arsitektur Web UI dan alur eksperimen

Web UI adalah control plane lokal untuk menjalankan workflow kMoL yang umum. Browser tidak mengakses CLI atau gRPC secara langsung; permintaan eksperimen divalidasi dan dijalankan oleh API:

```text
Browser (React + TypeScript)
        │ HTTP / SSE
        ▼
FastAPI + static UI (container kmol-web)
        ├── Run manager ── subprocess: kmol train | eval | predict
        ├── SQLite + log/config run ── data/logs/webui/
        └── health check ── gRPC MiLa (mila-server:8024)
                                  │
                                  ▼
                         Container mila-server

Host browser/API: 127.0.0.1:8010       Host gRPC: 127.0.0.1:8024
                     Kedua port hanya dipublikasikan ke loopback
```

- **UI dan API:** bundle React/TypeScript dibuat saat image dibangun, lalu disajikan oleh FastAPI. Sidebar membuka tampilan Overview, Eksperimen, Dataset, dan Federated Learning yang berbeda. API menyediakan preset, metadata/validasi dataset, checkpoint, riwayat run, pembatalan, health check, dan log/progres melalui Server-Sent Events (SSE).
- **Eksekusi job:** API hanya menerima preset `tox21_low_hw` dan job `train`, `eval`, atau `predict`. Run manager mengizinkan satu job aktif pada satu waktu dan menjalankan CLI kMoL sebagai subprocess—bukan menerima command atau path konfigurasi bebas dari browser.
- **Dataset di UI:** halaman Dataset membaca metadata dari preset aktif dan memvalidasi keberadaan file serta kolom CSV yang diwajibkan. Pengelolaan ini read-only: upload dan pemilihan dataset lain belum didukung.
- **Checkpoint dan data:** checkpoint evaluasi/prediksi harus berupa file `.pt` yang ada di dalam `data/`. Kedua container memakai `./data` yang sama, sehingga dataset, checkpoint, dan hasil eksperimen tetap tersedia di host.
- **MiLa:** server Federated Learning berjalan sebagai service terpisah. API hanya memeriksa apakah endpoint gRPC dapat dijangkau melalui jaringan internal Compose; ini bukan indikator bahwa sesi FL atau client sedang berjalan. Pengaturan server/client dan pemantauan ronde dilakukan melalui Docker/CLI, bukan dari browser. Port host `8024` dipublikasikan hanya untuk akses lokal.

Alur pengguna yang disarankan:

1. Siapkan dataset smoke test satu kali. Preset Web UI memakai `data/datasets/tox21_mini.csv`.
2. Build dan jalankan stack, lalu pastikan service `kmol-web` sehat dengan `docker compose ps`.
3. Buka `http://localhost:8010`, lalu gunakan halaman **Eksperimen** untuk memilih **Training** dan menjalankan preset CPU smoke test. UI menampilkan status run, progres epoch, serta log langsung. Overview merangkum status workspace dan eksperimen terbaru.
4. Setelah training selesai, pilih **Evaluasi** atau **Prediksi**, lalu pilih checkpoint hasil training dari daftar checkpoint di `data/logs/`.
5. Riwayat dan log Web UI disimpan di `data/logs/webui/`; checkpoint dan output model mengikuti path pada preset. Setelah API dimulai ulang, run yang sebelumnya masih aktif ditandai `interrupted`, sedangkan riwayat selesai tetap tersimpan.

Halaman **Dataset** menampilkan status, skema, dan jumlah baris dari CSV Tox21 mini yang dipakai preset aktif; halaman ini tidak mengunggah atau mengganti dataset. Halaman **Federated Learning** menampilkan keterjangkauan endpoint MiLa dan panduan workflow lokal, bukan kontrol lifecycle atau metrik sesi FL. Untuk konfigurasi eksperimen lain, lebih banyak job, atau kontrol rinci Federated Learning, gunakan CLI dan file konfigurasi kMoL seperti dijelaskan di bagian berikutnya. Jangan memublikasikan port API/gRPC ke jaringan publik tanpa menambahkan autentikasi dan perlindungan transport yang sesuai.

1. **Siapkan dataset smoke test CPU** (tanpa mengekstrak seluruh arsip dataset):
   ```bash
   py -3 scripts\create_tox21_smoke_dataset.py data\datasets.zip data\datasets\tox21_mini.csv
   ```
   Perintah ini mengekstrak hanya CSV Tox21 dan membuat sampel 64 baris yang dipakai preset smoke test.

2. **Build image dan jalankan Web UI serta MiLa:**
   ```bash
   docker compose up -d --build
   docker compose ps
   ```
   Buka **http://localhost:8010** untuk dashboard eksperimen. Log: `docker compose logs -f kmol-web mila-server`. Hentikan dengan `docker compose down`.

3. **Jalankan job kMoL CLI ringan (`train`, `eval`, `predict`) di CPU:**
   Memakai dataset smoke 64 baris (`data/datasets/tox21_mini.csv`) dan preset (`data/configs/model/tox21_low_hw.json`):
   ```bash
   docker run --rm --memory=1536m --cpus=2 \
     -v ./data:/home/kmol/data \
     elix-kmol:lite kmol train data/configs/model/tox21_low_hw.json
   ```
   Config Federated Learning ringan untuk server dan dua client lokal tersedia di `data/configs/mila/local_low_hw/`.

4. **Jalankan client FL ringan (di terminal terpisah):**
   Config client bawaan mengarah ke `127.0.0.1:8024`, yang hanya berhasil kalau client berjalan di network namespace host Docker. Kalau setiap client berjalan di container masing-masing, arahkan `grpc_configuration.target` ke server — misalnya `mila-server:8024` (nama service di compose) atau `host.docker.internal:8024` — dan hubungkan client ke network Docker yang sama:
   ```bash
   # client1_net.json / client2_net.json memakai "target": "mila-server:8024"
   docker run --rm --name kmol-client1 --network kmol_default \
     --memory=1536m --cpus=2 \
     -v ./data:/home/kmol/data \
     elix-kmol:lite mila client data/configs/mila/local_low_hw/client1_net.json

   docker run --rm --name kmol-client2 --network kmol_default \
     --memory=1536m --cpus=2 \
     -v ./data:/home/kmol/data \
     elix-kmol:lite mila client data/configs/mila/local_low_hw/client2_net.json
   ```
   Server (`rounds_count: 3`, `minimum_clients: 2`) mengagregasi setiap ronde dan menulis file `*.aggregate.pt` ke `data/logs/mila_low_hw/server/<timestamp>/`. Checkpoint client tersimpan di `data/logs/mila_low_hw/local_client*/`.

   *(Untuk membuat ulang stub protobuf/gRPC untuk `protobuf 4.x`, jalankan `python -m grpc_tools.protoc` terhadap `src/mila/protocol_buffers/mila.proto` dan pertahankan import relatif `from . import mila_pb2 as mila__pb2` di `mila_pb2_grpc.py`.)*

### Menjalankan di Windows (PowerShell)

Contoh perintah di README ini memakai bash (`make`, `$(id -u)`, `./data`). Di **PowerShell** perintah `make` tidak tersedia dan syntax `$(...)` tidak berlaku. Gunakan perintah Docker langsung berikut (dari root repo `C:\kmol`):

```powershell
# Siapkan dataset smoke test (64 baris) dari arsip
py -3 scripts\create_tox21_smoke_dataset.py data\datasets.zip data\datasets\tox21_mini.csv

# Build image lite dan jalankan Web UI + server FL
docker compose up -d --build

# Buka dashboard
Start-Process http://localhost:8010

# Training lokal (CPU)
docker run --rm --memory=1536m --cpus=2 -v "${PWD}/data:/home/kmol/data" elix-kmol:lite kmol train data/configs/model/tox21_low_hw.json

# Client federated — jalankan di terminal terpisah, 2x
docker run --rm --network kmol_default --memory=1536m --cpus=2 -v "${PWD}/data:/home/kmol/data" elix-kmol:lite mila client data/configs/mila/local_low_hw/client1_net.json
docker run --rm --network kmol_default --memory=1536m --cpus=2 -v "${PWD}/data:/home/kmol/data" elix-kmol:lite mila client data/configs/mila/local_low_hw/client2_net.json

# Utilitas
docker compose ps
docker compose logs -f
docker compose down
```

> **Catatan penting untuk Windows:**
> - Jangan gunakan `--gpus=all` — image `elix-kmol:lite` adalah CPU-only.
> - Image CUDA penuh `elix-kmol:<versi>` hanya bisa di-build lewat `make build-docker` di Linux + GPU; di Windows pakai `elix-kmol:lite`.
> - Client FL di container wajib memakai `--network kmol_default` dan config `*_net.json` (target `mila-server:8024`), karena `127.0.0.1` di dalam container menunjuk ke container itu sendiri.

## Cara pakai kMoL

Semua eksperimen dijalankan lewat **file konfigurasi (JSON)**.

Dokumentasi lengkap cara menulis config ada di bagian 3.4 pada `docs/documentation.pdf`.
Contoh config tersedia di `data/configs/model/`.

Setiap eksperimen dimulai dari sebuah dataset.
Pada contoh ini kita pakai [Dataset Tox21](https://tripod.nih.gov/tox21/challenge/data.jsp) dengan pengaturan eksperimen di `data/configs/model/tox21.json`.
Setelah dataset diunduh ke lokasi yang sesuai, arahkan ke dataset lewat opsi `"input_path"` di file JSON tersebut.

### Training
Perintah `train` dipakai untuk melatih model.

```bash
kmol train data/configs/model/tox21.json
```

### Mencari checkpoint terbaik
Training menyimpan checkpoint untuk setiap epoch.
Checkpoint ini bisa dievaluasi pada test split untuk mencari yang paling baik dengan perintah `find_best_checkpoint`.

```bash
kmol find_best_checkpoint data/configs/model/tox21.json
```

### Validasi (satu checkpoint)
Jika `checkpoint_path` diisi di file JSON untuk checkpoint tertentu, checkpoint itu bisa dievaluasi dengan perintah `eval`.

```bash
kmol eval data/configs/model/tox21.json
```

### Prediksi
Inferensi bisa dijalankan dengan perintah `predict`.
Secara default inferensi dilakukan pada test split.

```bash
kmol predict data/configs/model/tox21.json
```

Daftar semua perintah yang tersedia ada di dokumentasi.

## Contoh Federated Learning

Sama seperti training lokal, dibutuhkan file konfigurasi JSON untuk pengaturan training.

Selain itu, dibutuhkan file konfigurasi untuk server dan masing-masing client agar komunikasi terjalin dengan benar.
Dokumentasi cara mengkonfigurasi server dan client ada di bagian 3.5.1 dan 3.5.2 pada `docs/documentation.pdf`.
Contoh config tersedia di `data/configs/mila/`.

### Parameter Box dan gRPC

Ada dua cara menjalankan contoh federated: lewat protokol **gRPC** (client terhubung langsung ke server) atau lewat **Box** (model dikirim ke folder shared Box). Untuk Box perlu setup khusus di sisi Box — tidak dijelaskan di sini, lihat `docs/box_documentation.pdf`.

Parameter gRPC diisi di `grpc_configuration`, contohnya:

```json
  "server_type": "mila.services.servers.GrpcServer",
  "server_manager_type": "mila.services.server_manager.GrpcServicer",
  ...
  "grpc_configuration": {
    "target": "localhost:8024",

    "options": [
          ["grpc.max_send_message_length", 1000000000],
          ["grpc.max_receive_message_length", 1000000000],
          ["grpc.ssl_target_name_override", "localhost"]
      ],

    "use_secure_connection": false,
    "ssl_private_key": "data/certificates/client.key",
    "ssl_cert": "data/certificates/client.crt",
    "ssl_root_cert": "data/certificates/rootCA.pem"
  }
```

Config client hanya perlu mengganti parameter `client_type` menjadi `mila.services.clients.GrpcClient` (tanpa `server_type` dan `server_manager_type`).

> **Catatan:** kalau ingin memakai nilai default, `grpc_configuration` tetap harus diisi — boleh dictionary kosong `{}`.

Untuk Box, bentuk config-nya mirip:

```json
  "server_type": "mila.services.servers.BoxServer",
  "server_manager_type": "mila.services.server_manager.BoxServicer",
  ...
  "box_configuration": {
    "box_configuration_path": "example_jwt_config.json",
    "shared_dir_name": "example-folder-jwt",
    "save_path": "my_path_inside_shared_dir_name",
    "group_name": "jwt-application-group-name"
  }
```

Sama seperti gRPC, config client cukup mengisi `client_type` dengan `mila.services.clients.BoxClient`.

- `box_configuration_path`: file key pair public/private yang diunduh saat setup admin,
- `shared_dir_name`: nama direktori yang di-share ke grup aplikasi,
- `save_path`: path di dalam `shared_dir_name` tempat log training dan bobot disimpan (ditambah layer tanggal-waktu otomatis),
- `group_name`: nama grup aplikasi.

### Menjalankan server
Server harus dinyalakan dulu sebelum client mulai terhubung.

```bash
mila server data/configs/mila/naive_aggregator/tox21/clients/2/server.json
```

### Menjalankan client
Setelah server aktif, client bisa bergabung ke proses federated learning.

```bash
mila client data/configs/mila/naive_aggregator/tox21/clients/2/client1.json
```

Server bisa dikonfigurasi untuk menunggu jumlah client tertentu.
Client lain bisa disimulasikan dari terminal baru:

```bash
mila client data/configs/mila/naive_aggregator/tox21/clients/2/client2.json
```

### Menjalankan Agregasi lewat Command Line

Setelah semua model dijalankan lewat modul kmol, agregasi bisa dilakukan dengan script.

Gunakan argumen command line baru bernama `kmol-script`. Argumen ini hanya menerima satu file config berisi semua parameter yang dibutuhkan script.

Dalam kasus ini kita mau menjalankan agregasi manual:

```
kmol-script data/configs/scripts/manual_aggregator.yaml
```

`manual_aggregator.yaml` isinya sebagai berikut:

```yaml
script:
  type: "manual_aggregation"
  chekpoint_paths:
    - data/logs/local/tester1/2022-10-20_17-10/checkpoint_10.pt
    - data/logs/local/tester2/2022-10-20_17-10/checkpoint_10.pt
    - data/logs/local/tester3/2022-10-20_17-10/checkpoint_10.pt
  aggregator_type: "mila.aggregators.WeightedTorchAggregator"
  aggregator_options:
    weights: [0.8, 0.1, 0.1]
  save_path: "data/logs/manual_aggregator/2.aggregator"
```

- `type`: jenis script yang akan dijalankan.
- `chekpoint_paths` (ejaan persis seperti yang diharapkan `src/mila/scripts/manual_aggregation.py`): daftar path checkpoint yang mau diagregasi.
- `aggregator_type`: jenis aggregator yang dipakai.
- `aggregator_options`: argumen untuk membuat aggregator.

> **Catatan:** untuk `WeightedTorchAggregator`, argumen `weights` sedikit berbeda — di mila seharusnya berbentuk dictionary, tapi di sini cukup berupa list bobot. Urutan bobot mengikuti urutan `chekpoint_paths`.

- `save_path`: tempat menyimpan hasil agregasi.

Kalau perlu aggregator lain, cukup ganti `aggregator_type` dan `aggregator_options`.
Daftar aggregator beserta argumennya ada di `src/mila/aggregators.py`.

## Laporan Arsitektur & QA

Dokumentasi lengkap arsitektur, alur kerja end-to-end, temuan QA, catatan penguatan keamanan, dan hasil verifikasi hardware rendah ada di [`kmol.md`](kmol.md).

Perbaikan reliabilitas dan keamanan penting di workspace ini:
- **Core / ML:** penanganan `matplotlib` yang aman (`Agg`) di `LearningRareFinder`, `raise SplitError` untuk rasio split tidak valid, agregasi metrik yang aman terhadap `NaN` (`PredictionProcessor.compute_statistics`), pembersihan `HookProbe` di `Predictor.run`, tidak ada duplikasi `prediction_additional_columns` pada `predict` multitask, `MultiHeadMaskedLoss` & `PaddedLoss` yang tidak mutasi dan aman terhadap nol, perbaikan variable shadowing di `OnlinePreprocessor`, guard timestamp `Config.cloned_update()`, perbaikan `CsvLoader.get_all()`, dan nama modul unik untuk `custom_featurizers`.
- **MiLa Federated Learning & Keamanan:** perbaikan normalisasi bobot `BenchmarkedTorchAggregator` (`minimized_metric=True`) dan dtype tensor integer, perbaikan circular import di `box_servicer.py`, stub gRPC yang kompatibel dengan `protobuf 4.x` (`mila_pb2*.py`), mutex locking + parsing IPv6 + validasi nama client di `GrpcServicer`, penanganan timeout di `ServerManager`, terminasi bersih di `BoxServer`, serta URL-encoding + HTTP timeout di `ExternalApiFeaturizer`.
- **Docker & Low-HW:** penambahan `docker/Dockerfile.lite`, `docker/requirements-lite.txt`, `docker-compose.yml`, dukungan build opsional `KMOL_LITE=1`, line ending LF di seluruh script `docker/`, dan entrypoint container yang aman untuk UID/GID.

## Sitasi
```
@article{kmol,
    author={Cozac, Romeo and Hasic, Haris and Choong, Jun Jin and Richard, Vincent and Beheshti, Loic and Froehlich, Cyrille and Koyama, Takuto and Matsumoto, Shigeyuki and Kojima, Ryosuke and Iwata, Hiroaki and Hasegawa, Aki and Otsuka, Takao and Okuno, Yasushi},
    title={kMoL: an open-source machine and federated learning library for drug discovery},
    journal={Journal of Cheminformatics},
    year={2025},
    month={Feb},
    volume={17},
    number={1},
    doi={10.1186/s13321-025-00967-9},
    url={https://doi.org/10.1186/s13321-025-00967-9}
}
```
