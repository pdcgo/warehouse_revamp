#!/usr/bin/env bash
# Writes the stable exe's settings file — build/staging/bin/config.yaml — for pipeline/stable.yaml's swap step
# (a-stable-build-is-app-development-exe-in-bin, 🔄 2026-11-30: the stable build is configured by a YAML file, not by
# environment variables). Its keys are the yaml tags of backend/cmd/app_development/config.go's Config; the stable exe
# (-tags stable) reads this file from its own folder and nothing else — never the environment — and refuses to start
# without it or without any of backend/cmd/app_development/stable's ConfigKeys.
#
#   PORT=8095 DSN='host=… dbname=warehouse_stable …' PROJECT=warehouse-stable DOCUMENTS='D:\…\build\staging\bin\data\documents' \
#     EMULATOR=localhost:8085 bash pipeline/stable/write_config.sh build/staging/bin/config.yaml
#
# OTLP (default http://localhost:4317, the local Jaeger of docker-compose.yaml) is where the exe sends its traces
# (a-trace-runs-from-the-click-to-the-listener), filed under the service name app_stable so they read apart from the
# dev server's; OTLP='' writes no address — tracing off.
#
# Every value is written as a single-quoted YAML scalar (a ' inside it doubled), so a DSN whose password holds `#`, `:`,
# `"`, `'` or `\` reads back exactly as given; a value holding a line break or another control character is refused.
# Pinned by backend/cmd/app_development/config_test.go, which runs this script and parses what it writes into Config.
set -euo pipefail

out="${1:?usage: write_config.sh <the config.yaml to write>}"
: "${PORT:?PORT — the port of the exe}"
: "${DSN:?DSN — the stable database}"
: "${PROJECT:?PROJECT — its Pub/Sub emulator project}"
: "${DOCUMENTS:?DOCUMENTS — its documents folder, as the exe reads it}"
emulator="${EMULATOR:-localhost:8085}"
otlp="${OTLP-http://localhost:4317}"
url="http://localhost:$PORT"

# yaml_quote <name> <value>: the value as a single-quoted YAML scalar. The name is only for the refusal, which never
# prints the value — a DSN carries the database password.
yaml_quote() {
  if [[ "$2" =~ [[:cntrl:]] ]]; then
    echo "✗ the stable setting $1 holds a line break or another control character — config.yaml not written" >&2
    return 1
  fi
  local q="'"
  printf "'%s'" "${2//$q/$q$q}"
}

# Quoted first, each on its own line, so a refusal stops the script (set -e) before anything is written.
addr=$(yaml_quote addr "localhost:$PORT")
database_url=$(yaml_quote database_url "$DSN")
origin=$(yaml_quote allowed_origins "$url")
internal_base_url=$(yaml_quote internal_base_url "$url")
public_url=$(yaml_quote public_url "$url")
app_url=$(yaml_quote app_url "$url")
document_base_url=$(yaml_quote document_base_url "$url/local-storage")
document_storage_dir=$(yaml_quote document_storage_dir "$DOCUMENTS")
pubsub_project=$(yaml_quote pubsub_project "$PROJECT")
pubsub_emulator_host=$(yaml_quote pubsub_emulator_host "$emulator")
otlp_endpoint=$(yaml_quote otlp_endpoint "$otlp")

# Written beside, then moved over the old file: a refused or half-written run never leaves a broken config.yaml.
tmp="$out.tmp"
cat > "$tmp" <<EOF
# The stable exe's settings — written by pipeline/stable.yaml (pipeline/stable/write_config.sh) on every run, so a
# hand edit lasts until the next run. The stable build reads this file from its own folder and nothing else: the
# environment of the window that starts it is never read.
addr: $addr
database_url: $database_url
allowed_origins:
  - $origin
internal_base_url: $internal_base_url
public_url: $public_url
app_url: $app_url
document_base_url: $document_base_url
document_storage_dir: $document_storage_dir
pubsub_project: $pubsub_project
pubsub_emulator_host: $pubsub_emulator_host
# Empty: the in-process cache, so no keyspace is shared with dev.
redis_addr: ''
# Traces go to the local Jaeger (viewer http://localhost:16686), filed apart from the dev server's. An empty
# otlp_endpoint = tracing off; nothing fails when no Jaeger runs.
tracing:
  otlp_endpoint: $otlp_endpoint
  sample_ratio: 1
  service_name: 'app_stable'
EOF
mv -f "$tmp" "$out"
