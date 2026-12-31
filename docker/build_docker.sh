#!/bin/bash
set -e

echo " -o- Preparing kMoL source..."
rm -f docker/kmol.tar.gz
cp environment.yml docker/environment.yml
tar \
    --owner=0 --group=0 --no-same-owner \
    --exclude='*.egg-info' \
    --exclude='__pycache__' \
    --exclude='*.so' \
    -cf docker/kmol.tar.gz \
    LICENSE.txt README.md pyproject.toml setup.cfg setup.py ./src

KMOL_VERSION=$(grep '^version *= *' setup.cfg | sed 's/^version *= *\([0-9.]*\)/\1/' | tr -d '\r')

echo " -o- Creating docker image elix-kmol:${KMOL_VERSION}..."
cd docker
docker build -t "elix-kmol:${KMOL_VERSION}" .

echo
echo " -o-o-o-o-o-o-o-o-o-o-o-o-"
echo " -o-       Usage       -o-"
echo " -o-o-o-o-o-o-o-o-o-o-o-o-"
echo
echo "   - Simplest command (start kmol {job} {path_to_config} in a container)"
echo "     docker run --rm -ti --gpus=all -e KMOL_UID=\$(id -u) -e KMOL_GID=\$(id -g) -v ./data:/home/kmol/data elix-kmol:${KMOL_VERSION} {job} {path_to_config}"
echo
echo "   - Start an interactive shell in the kMoL virtual environment"
echo "     docker run --rm -ti --gpus=all -e KMOL_UID=\$(id -u) -e KMOL_GID=\$(id -g) -v ./data:/home/kmol/data elix-kmol:${KMOL_VERSION}"
echo
echo " -o-o-o-o-o-o-o-o-o-o-o-o-"
echo
