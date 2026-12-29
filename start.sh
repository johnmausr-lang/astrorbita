#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
docker compose version >/dev/null
if [[ -f .env ]]; then
  echo 'В этой папке уже есть настройки. Для обновления используйте DEPLOY.md. Ничего не изменено.'
  exit 1
fi
domain=${1:-}
if [[ "$domain" == --local ]]; then
  opts=()
  domain=localhost
elif [[ "$domain" =~ ^([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$ && "$domain" != quiz.example.org ]]; then
  opts=(--profile https)
else
  echo 'Укажите свой домен без https:// или используйте bash start.sh --local'
  exit 1
fi
sed "s/^DOMAIN=.*/DOMAIN=$domain/" .env.example >.env
docker compose "${opts[@]}" config --quiet
docker compose "${opts[@]}" up -d --build --wait --wait-timeout 120
if [[ "$domain" == localhost ]]; then
  echo "Проверка с сервера: curl http://127.0.0.1:${GAME_PORT:-3000}/healthz"
else
  echo "Проверьте https://$domain/ после выпуска сертификата Caddy."
fi
