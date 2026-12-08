#!/bin/sh
# Deploy the committed HEAD to the signaling server VM (see README "Deploy server").
# Keeps ~/randcall/.env and ~/randcall/data on the VM. Usage: npm run deploy [-- host]
set -eu
HOST=${1:-${DEPLOY_HOST:-chacha-vm}}
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || echo "warning: uncommitted changes are not deployed (only HEAD is)"
echo "deploying $(git rev-parse --short HEAD) to $HOST"
git archive HEAD server scripts web package.json package-lock.json | ssh "$HOST" '
  set -eu
  cd ~/randcall
  rm -rf server scripts web
  tar -x
  PATH=$HOME/.local/node/bin:$PATH npm ci --omit=dev --no-audit --no-fund >/dev/null
  sudo systemctl restart randcall
  sleep 2
  systemctl is-active --quiet randcall || { journalctl -u randcall -n 20 --no-pager; exit 1; }
  curl -fsS -o /dev/null http://127.0.0.1:3000/ || { echo "health check failed"; exit 1; }
'
echo "$HOST: randcall running $(git rev-parse --short HEAD)"
