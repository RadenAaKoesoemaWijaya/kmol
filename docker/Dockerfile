FROM ubuntu:24.04 AS base

COPY scripts/install-packages.sh /usr/local/bin/install-packages.sh

RUN \
  /bin/echo 'force-unsafe-io' > /etc/dpkg/dpkg.cfg.d/02apt-speedup &&\
  /bin/echo 'Acquire::http::No-Cache "true";' > /etc/apt/apt.conf.d/docker-no-cache &&\
  /bin/echo 'Apt::Install-Recommends "false";' > /etc/apt/apt.conf.d/docker-no-recommends

ARG TIMEZONE="Asia/Tokyo"
RUN \
  /usr/local/bin/install-packages.sh tzdata &&\
  (/bin/echo "tzdata tzdata/Areas select ${TIMEZONE%/*}" | /usr/bin/debconf-set-selections) &&\
  (/bin/echo "tzdata tzdata/Zones/Asia select ${TIMEZONE#*/}" | /usr/bin/debconf-set-selections) &&\
  /bin/rm -f /etc/localtime /etc/timezone &&\
  /usr/sbin/dpkg-reconfigure -f noninteractive tzdata

RUN /usr/local/bin/install-packages.sh locales ca-certificates

RUN \
  for l in ja_JP.UTF-8 en_US.UTF-8; do sed -i "/${l}/s/^#[[:space:]]//" /etc/locale.gen; done && \
  /usr/sbin/locale-gen && \
  /usr/sbin/update-locale

ENV LC_ALL=en_US.UTF-8

RUN mkdir -p /etc/xdg/pip && \
    ( echo "[global]"; \
      echo "no-cache-dir = true"; \
      echo "timeout = 60"; \
    ) > /etc/xdg/pip/pip.conf

# Downloading and setting up conda
FROM base AS conda-install

RUN /usr/local/bin/install-packages.sh wget

RUN mkdir -p /opt/elix

ARG CONDA_VERSION=25.11.0-1
RUN bash -c 'set -e; ( wget -O ./Miniforge3-${CONDA_VERSION}-Linux-x86_64.sh https://github.com/conda-forge/miniforge/releases/download/${CONDA_VERSION}/Miniforge3-${CONDA_VERSION}-Linux-x86_64.sh && \
    chmod 755 ./Miniforge3-${CONDA_VERSION}-Linux-x86_64.sh && \
    ./Miniforge3-${CONDA_VERSION}-Linux-x86_64.sh -b -p /opt/elix-inc/py-runtime && \
    rm -f ./Miniforge3-${CONDA_VERSION}-Linux-x86_64.sh )'

COPY scripts/setup /opt/elix-inc/py-runtime/setup
RUN chmod 755 /opt/elix-inc/py-runtime/setup

RUN bash -c 'set -e; ( \
 eval "$(/opt/elix-inc/py-runtime/setup)"; \
 enable-conda; \
 conda config --system --set notify_outdated_conda false; \
 conda config --system --set auto_update_conda false; \
 conda config --system --add envs_dirs /opt/envs )'

FROM base

ENV NVIDIA_VISIBLE_DEVICES=all
ENV MPLCONFIGDIR=/home/kmol/data/.mplconfig
ENV MAMBA_ROOT_PREFIX=/opt/elix-inc/py-runtime
ENV MAMBA_NO_BANNER=1

RUN /usr/local/bin/install-packages.sh adduser gosu wget build-essential libxml2-dev vim

COPY --from=conda-install /opt/elix-inc /opt/elix-inc

COPY scripts/setup /opt/elix-inc/py-runtime/setup
COPY scripts/99-conda.sh /etc/profile.d/99-conda.sh
RUN chmod 755 /opt/elix-inc/py-runtime/setup /etc/profile.d/99-conda.sh

RUN mkdir -p /opt/envs

COPY environment.yml /tmp/environment.yml

# Stage 1: Core Python 3.9.17 + PyTorch 1.13.1 CUDA 11.7 + compilers (low-RAM mamba solve)
RUN bash -c 'set -euo pipefail; \
 /opt/elix-inc/py-runtime/bin/mamba create -p /opt/envs/kmol -y --override-channels \
   -c pytorch -c nvidia/label/cuda-11.7.0 -c conda-forge \
   python=3.9.17 python_abi=3.9 numpy=1.24.4 \
   pytorch::pytorch=1.13.1 pytorch::torchvision=0.14.1 pytorch::torchaudio=0.13.1 \
   pytorch::pytorch-cuda=11.7 pytorch::pytorch-mutex=1.0 \
   cuda=11.7.0 cudatoolkit=11.7.0 \
   mkl=2024.0.0 gcc=11.4.0 gxx=11.4.0 cython=0.29.33; \
 /opt/elix-inc/py-runtime/bin/mamba clean -a -f -y'

# Stage 2: PyTorch Geometric extensions
RUN bash -c 'set -euo pipefail; \
 /opt/elix-inc/py-runtime/bin/mamba install -p /opt/envs/kmol -y --override-channels \
   -c pyg -c pytorch -c nvidia/label/cuda-11.7.0 -c conda-forge \
   pyg::pyg=2.3.0 pyg::pytorch-cluster=1.6.0 pyg::pytorch-scatter=2.1.1 \
   pyg::pytorch-sparse=0.6.16 pyg::pytorch-spline-conv=1.2.2; \
 /opt/elix-inc/py-runtime/bin/mamba clean -a -f -y'

# Stage 3: Cheminformatics & C++ libraries
RUN bash -c 'set -euo pipefail; \
 /opt/elix-inc/py-runtime/bin/mamba install -p /opt/envs/kmol -y --override-channels \
   -c mordred-descriptor -c conda-forge \
   rdkit=2022.9.4 openbabel=3.1.1 ambertools=22.0 mordred=1.2.0 \
   networkx=2.5.1 mdanalysis libprotobuf=3.21.12; \
 /opt/elix-inc/py-runtime/bin/mamba clean -a -f -y'

# Stage 4: Pure-Python / wheel packages (avoids conda SAT solver memory spike)
RUN bash -c 'set -euo pipefail; \
 eval "$(/opt/elix-inc/py-runtime/setup)"; \
 enable-conda kmol; \
 pip install --no-cache-dir \
   biopandas==0.4.1 cairosvg==2.5.2 captum==0.5.0 dask==2023.4.0 distributed==2023.4.0 \
   dm-tree==0.1.6 grpcio==1.54.2 grpcio-tools==1.54.2 openpyxl==3.1.1 optuna==2.4.0 \
   pandas==1.5.2 pyhumps==1.6.1 pytest==8.3.3 requests==2.26.0 rich==12.6.0 \
   scikit-learn==1.2.1 typing-extensions==4.3.0 protobuf==3.20.3 matplotlib; \
 rm -f /tmp/environment.yml'

COPY scripts/run_kmol.sh /opt/elix-inc/run_kmol.sh
COPY scripts/run_mila.sh /opt/elix-inc/run_mila.sh
COPY scripts/run_script.sh /opt/elix-inc/run_script.sh
RUN chmod 755 /opt/elix-inc/run_kmol.sh /opt/elix-inc/run_mila.sh /opt/elix-inc/run_script.sh

RUN mkdir -p /opt/src
ADD kmol.tar.gz /opt/src

RUN bash -c 'set -euo pipefail; \
 eval "$(/opt/elix-inc/py-runtime/setup)"; \
 enable-conda kmol; \
 cd /opt/src; \
 export TORCH_CUDA_ARCH_LIST="6.0 6.1 7.0 7.5 8.0 8.6+PTX"; \
 pip install --no-build-isolation '.[full,web]'; \
 cd /opt; \
 rm -rf /opt/src'

ENTRYPOINT [ "/opt/elix-inc/run_kmol.sh" ]
