#!/usr/bin/env bash
# Calls every route on the deployed API and checks the status codes.
# Usage: TOKEN=$(./scripts/get_token.sh you@example.com 'testpass123') ./scripts/smoke_test.sh [stack-name]
set -uo pipefail

STACK="${1:-potatojam-backend}"
: "${TOKEN:?set TOKEN first: TOKEN=\$(./scripts/get_token.sh EMAIL PASSWORD)}"
API="$(aws cloudformation describe-stacks --stack-name "$STACK" \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)"
echo "API: $API"

FAILS=0
BODY_FILE="$(mktemp)"
trap 'rm -f "$BODY_FILE"' EXIT

# check NAME EXPECTED_STATUS METHOD PATH [JSON_BODY] [noauth]
check() {
  local name="$1" expected="$2" method="$3" path="$4" data="${5:-}" auth=(-H "Authorization: Bearer $TOKEN")
  [[ "${6:-}" == "noauth" ]] && auth=()
  local args=(-s -o "$BODY_FILE" -w "%{http_code}" -X "$method" "${auth[@]}" "$API$path")
  [[ -n "$data" ]] && args+=(-H "Content-Type: application/json" -d "$data")
  local status
  status="$(curl "${args[@]}")"
  if [[ "$status" == "$expected" ]]; then
    echo "PASS  $name ($status)"
  else
    echo "FAIL  $name: expected $expected, got $status -> $(cat "$BODY_FILE")"
    FAILS=$((FAILS + 1))
  fi
}

RECORDING='{"v":1,"title":"Smoke test jam","instrument":"piano","durationMs":1500,
"events":[{"t":0,"gesture":"fist","notes":["C4","E4","G4"],"durMs":500},
{"t":620,"gesture":"open_palm","notes":["A3","C4","E4"],"durMs":400}]}'

check "no token is rejected"        401 GET  /compositions "" noauth
check "get mappings"                200 GET  /mappings
check "save mappings"               200 PUT  /mappings '{"fist":["C4","E4","G4"],"open_palm":["A3","C4","E4"]}'
check "bad mappings rejected"       400 PUT  /mappings '{"fist":"C4"}'
check "save composition"            201 POST /compositions "$RECORDING"
ID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("compositionId",""))' "$BODY_FILE" 2>/dev/null)"
check "bad composition rejected"    400 POST /compositions '{"durationMs":-1,"events":[]}'
check "list compositions"           200 GET  /compositions
check "get composition (replay)"    200 GET  "/compositions/$ID"
check "delete composition"          204 DELETE "/compositions/$ID"
check "deleted one is gone"         404 GET  "/compositions/$ID"

echo
if [[ "$FAILS" -eq 0 ]]; then echo "All checks passed."; else echo "$FAILS check(s) failed."; exit 1; fi
