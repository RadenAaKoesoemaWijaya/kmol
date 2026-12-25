![](docs/logo.png)
--------------------------------------------------------------------------------

kMoL is a machine learning library for drug discovery and life sciences, with federated learning capabilities.
Some of its features include state-of-the-art graph-based predictive models, explainable AI components, and differential privacy for data protection.
The library was benchmarked on datasets containing ADME properties (Absorption, Distribution, Metabolism, Excretion), toxicity, and binding affinities values.

Models are built using PyTorch and PyTorch Geometric.

## Installation

kMoL can be used by installing it in a conda virtual environment or in a docker container. The following sections will describe how to install/use kMoL in each
installation mode. You can choose whichever better fit your needs.

### Using a conda virtual environment

This kind of installation is usually better if you already have conda installed or if you want to tweak kMoL code.
`scripts/install.sh` is a bash script written for Linux; on Windows run it from WSL or Git Bash, or prefer the Docker installation below.

```bash
make create-env
conda activate kmol
```

You can then run `kmol` commands in the current shell and code/configurations changes will be picked up immediately.
Refer to the 'kMoL usage' section below for parameters

### Using a docker container (Full CUDA)

A docker image will be created with a miniforge installation and the current version of kMoL. Beside docker and working gpu drivers
on the host, it will be self contained and can be used by multiple users. On the other hand, if you want to tweak the code, you'll need to rebuild the
images after each modification: for this it is more efficient to install kMoL in a virtual environment on the host (eventually switching to the
docker installation to share your version)

```bash
make build-docker
```

Once an image with the current version is created, you can run kmol by passing the job/config to the 'docker run' command like this:

```bash
# Simplest command, will run 'kmol {job} {path_to_config}' in a container
# (image tag elix-kmol:<version> is derived from `version` in setup.cfg by docker/build_docker.sh)
docker run --rm -ti --gpus=all -e KMOL_UID=$(id -u) -e KMOL_GID=$(id -g) -v ./data:/home/kmol/data elix-kmol:1.1.9.3 {job} {path_to_config}

# Running without a parameter will start an interactive shell in the same environment then manually launching commands is also possible
docker run --rm -ti --gpus=all -e KMOL_UID=$(id -u) -e KMOL_GID=$(id -g) -v ./data:/home/kmol/data elix-kmol:1.1.9.3
```

Note: The configuration files provided are intended to be used with the 'conda virtual environment' installation where kMoL is installed
in development mode. When using the docker image, you'll have to adjust the paths in the config files accordingly. For example, in the
configuration file "tox21.json", the "loader">"input_path" value is set to "data/datasets/tox21.csv": in the docker container this would point
to an incorrect location. Replace it with "/home/kmol/data/datasets/tox21.csv", matching the volume bind of the docker run command.

### Lightweight Local Mode (Low-Hardware PC / CPU-only Docker)

For local development or machines with limited hardware (e.g., low RAM / ≤ 4 GB Docker memory, no CUDA build toolchain), kMoL provides a lightweight CPU image (`elix-kmol:lite`) powered by `python:3.9.17-slim`, `torch==1.13.1+cpu`, and `torch-scatter==2.1.1+pt113cpu` (~434 MB compressed / ~1.99 GB on disk). Heavy optional dependencies (`openbabel`, `prody`, `openfold`, `algos`, `dask`, `intDesc`, `boxsdk`) are skipped/loaded lazily when `KMOL_LITE=1`.

> **Note on `localhost`:** kMoL is a CLI/ML library without a web UI or HTTP server. The only `localhost` network service is the **MiLa gRPC Federated Learning server** on port **`localhost:8024`**.

1. **Build the lightweight image:**
   ```bash
   docker build -f docker/Dockerfile.lite -t elix-kmol:lite docker
   ```

2. **Extract sample datasets (if `data/datasets/` is not extracted yet):**
   ```powershell
   # PowerShell (Windows)
   Expand-Archive -Path data/datasets.zip -DestinationPath data/ -Force
   ```

3. **Run the low-hardware MiLa gRPC Server on `localhost:8024` (via Docker Compose):**
   ```bash
   # Starts kmol-mila-server with limits: 1536m RAM, 2.0 CPUs, OMP/MKL_NUM_THREADS=2
   docker compose up -d
   docker compose ps
   docker compose logs -f
   docker compose down
   ```

4. **Run lightweight kMoL CLI jobs (`train`, `eval`, `predict`) on CPU:**
   Using the included 64-row smoke dataset (`data/datasets/tox21_mini.csv`) and preset (`data/configs/model/tox21_low_hw.json`):
   ```bash
   docker run --rm --memory=1536m --cpus=2 \
     -v ./data:/home/kmol/data \
     elix-kmol:lite kmol train data/configs/model/tox21_low_hw.json
   ```
   Low-hardware Federated Learning configs for the server and two local clients are available under `data/configs/mila/local_low_hw/`.

5. **Run the low-hardware FL clients (in separate terminals):**
   The bundled client configs target `127.0.0.1:8024`, which only works when the client runs on the Docker host network namespace. When each client runs in its own container, point `grpc_configuration.target` at the server instead — e.g. `mila-server:8024` (the compose service name) or `host.docker.internal:8024` — and attach the client to the same Docker network:
   ```bash
   # client1_net.json / client2_net.json use "target": "mila-server:8024"
   docker run --rm --name kmol-client1 --network kmol_default \
     --memory=1536m --cpus=2 \
     -v ./data:/home/kmol/data \
     elix-kmol:lite mila client data/configs/mila/local_low_hw/client1_net.json

   docker run --rm --name kmol-client2 --network kmol_default \
     --memory=1536m --cpus=2 \
     -v ./data:/home/kmol/data \
     elix-kmol:lite mila client data/configs/mila/local_low_hw/client2_net.json
   ```
   The server (`rounds_count: 3`, `minimum_clients: 2`) aggregates each round and writes `*.aggregate.pt` files under `data/logs/mila_low_hw/server/<timestamp>/`. Client checkpoints land in `data/logs/mila_low_hw/local_client*/`.

   *(To regenerate protobuf/gRPC stubs for `protobuf 4.x`, run `python -m grpc_tools.protoc` against `src/mila/protocol_buffers/mila.proto` and keep the relative import `from . import mila_pb2 as mila__pb2` in `mila_pb2_grpc.py`.)*

## kMoL usage

All experiments are performed using configuration files (JSON).

A detailed documentation on how to write configuration files can be found under section 3.4 of `docs/documentation.pdf`.
Sample configurations can be found under `data/configs/model/`.

Each experiment starts with a dataset.
In these examples we focus on the [Tox21 Dataset](https://tripod.nih.gov/tox21/challenge/data.jsp) for which we define the experimental settings in `data/configs/model/tox21.json`.
After downloading the dataset to a suitable location, point to dataset with the "input_path" option in this JSON file.

### Training
The `train` command can be used to train a model.

```bash
kmol train data/configs/model/tox21.json
```

### Finding the best checkpoint
Training will save a checkpoint for each individual epoch.
These can be evaluated on a test split to find the best performing one with the `find_best_checkpoint` command.

```bash
kmol find_best_checkpoint data/configs/model/tox21.json
```

### Validate (a single checkpoint):
If a `checkpoint_path` is set in the JSON file for a specific checkpoint, it can be evaluated with the `eval` command.

```bash
kmol eval data/configs/model/tox21.json
```

### Predict
Running inference is possible with the `predict` command.
This is performed on the test split by default.

```bash
kmol predict data/configs/model/tox21.json
```

A list of all available commands is available in the documentation.

## Federated Learning Examples

Similar to local training, a JSON configuration is needed to specify the training options.

In addition, a configuration file is needed for the server and each individual client to establish proper communication.
A detailed documentation on how to configure the server and clients can be found under section 3.5.1 and 3.5.2 of `docs/documentation.pdf` respectively.
Sample configurations can be found under `data/configs/mila/`.

### Box and Grpc parameters

There are two ways to run a federated example. One is with the grpc protocol to connect the client directly to the server. The second way uses box applications and sends the models to a box shared directory.  There is a needed set up to be done on Box for it to work. The set up won't be explained here, see `docs/box_documentation.pdf` for more details.

The grpc parameter should be contain in `grpc_configuration` like the following:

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

The client configuration only changes having the parameter `client_type` to `mila.services.clients.GrpcClient` istead of `server_type` and `server_manager_type`.

Note: if the user want to leave the default parameter it should still provide an empty directory to the grpc_configuration configuration.


As for box we will have a similar config type:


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

Similar to grpc the client config will only need `client_type` set to `mila.services.clients.BoxClient`

- `box_configuration_path`: The Public / private key pair file downloaded during the admin set up,
- `shared_dir_name`: The name of the directory shared with the group of the application,
- `save_path`: The path inside shared_dir_name where the training logs and weights should be save. To avoid issue we also add a date_time layer based on the time launched.,
- `group_name`: The name of the group of the application


### Starting the server
The server should start before clients start connecting.

```bash
mila server data/configs/mila/naive_aggregator/tox21/clients/2/server.json
```

### Starting a client
Once the server is up, clients can join the federated learning process.
```bash
mila client data/configs/mila/naive_aggregator/tox21/clients/2/client1.json
```

Servers can be configured to wait for a specific number of clients.
Another client can be simulated from a new terminal:
```bash
mila client data/configs/mila/naive_aggregator/tox21/clients/2/client2.json
```

### Runing a Aggregation in Command Line.

Once all model have been run with the kmol module, it is possible to aggregate it using
what we introduce as a script.

It is possible to use a new command line argument called `kmol-script`. This argument
expects only a config file containing all the necessary argument for that script.

In out case we are want to run a manual aggregation. So we can run:

```
kmol-script data/configs/scripts/manual_aggregator.yaml
```

`manual_aggregator.yaml` is define as the following:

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

- `type`: Would be the type of script we want to run.
- `chekpoint_paths` (sic — exact parameter name expected by `src/mila/scripts/manual_aggregation.py`): A list of checkpoint paths we want to aggregate.
- `aggregator_type`: The type of aggregator to use.
- `aggregator_options`: The argument taken to instanciate the aggregator.

Note: that for WeightedTorchAggregator the weights argument is a bit different.
In mila we are xpecting a dictionary, here a list of weight is enough. The order of
the weights should follow the order of the checkpoint_paths

- `save_path`: Were to save the aggregator.

If other type of aggregator is needed, only `aggregator_type` and `aggregator_options`
needs to be change.

You can find the aggregator and their argument in `src/mila/aggregators.py`

## Architecture & QA Report

A full architecture walkthrough, end-to-end workflows, QA findings, security hardening notes, and low-hardware verification results are documented in [`kmol.md`](kmol.md).

Notable reliability and security fixes included in this workspace:
- **Core / ML:** Safe `matplotlib` (`Agg`) handling in `LearningRareFinder`, `raise SplitError` on invalid split ratios, `NaN`-safe metric aggregation (`PredictionProcessor.compute_statistics`), `HookProbe` cleanup in `Predictor.run`, no duplicate `prediction_additional_columns` on multitask `predict`, non-mutating/zero-safe `MultiHeadMaskedLoss` & `PaddedLoss`, fixed variable shadowing in `OnlinePreprocessor`, `Config.cloned_update()` timestamp guard, `CsvLoader.get_all()` fix, and unique module names for `custom_featurizers`.
- **MiLa Federated Learning & Security:** Fixed `BenchmarkedTorchAggregator` weight normalization (`minimized_metric=True`) and integer tensor dtypes, circular import fix in `box_servicer.py`, regenerated `protobuf 4.x`-compatible gRPC stubs (`mila_pb2*.py`), mutex locking + IPv6 parsing + client name validation in `GrpcServicer`, timeout handling in `ServerManager`, clean termination in `BoxServer`, and URL-encoding + HTTP timeout in `ExternalApiFeaturizer`.
- **Docker & Low-HW:** Added `docker/Dockerfile.lite`, `docker/requirements-lite.txt`, `docker-compose.yml`, optional `KMOL_LITE=1` build support, LF line endings across `docker/` scripts, and UID/GID-safe container entrypoints.

## Cite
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
