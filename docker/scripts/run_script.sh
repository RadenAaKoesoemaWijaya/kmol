#!/bin/bash -e

KMOL_UID="${KMOL_UID:-1000}"
KMOL_GID="${KMOL_GID:-1000}"

mkdir -p /home/kmol
chown ${KMOL_UID}:${KMOL_GID} /home/kmol

if ! getent group kmol > /dev/null; then
  if getent group ${KMOL_GID} > /dev/null; then
    existing_group=$(getent group ${KMOL_GID} | cut -d: -f1)
    groupmod -n kmol "${existing_group}"
  else
    addgroup -q --gid ${KMOL_GID} kmol
  fi
fi

if ! getent passwd kmol > /dev/null; then
  if getent passwd ${KMOL_UID} > /dev/null; then
    existing_user=$(getent passwd ${KMOL_UID} | cut -d: -f1)
    usermod -l kmol -d /home/kmol -g kmol -s /bin/bash "${existing_user}"
  else
    adduser -q --disabled-password --uid ${KMOL_UID} --shell /bin/bash --ingroup kmol --gecos "kMoL user" kmol
  fi
fi

if ! id -Gn kmol | grep -qw kmol; then
  adduser -q kmol kmol
fi

cd /home/kmol
gosu kmol mkdir -p "${MPLCONFIGDIR:-/home/kmol/data/.mplconfig}"

if [[ $# -eq 0 ]]; then
  exec gosu kmol /bin/bash --login -i
else
  exec gosu kmol /bin/bash --login -i -c "kmol-script $*"
fi
