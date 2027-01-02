#!/bin/bash
# Giro completo: server locale + app sul simulatore + controllo di cosa è arrivato.
# Dal Mac, nella cartella principale: PYTHON=python3.12 bash ios/ci/prova.sh (da 3.10 a 3.13)
set -euo pipefail
cd "$(dirname "$0")/../.."
OUT="${OUT:-/tmp/runasone-prova}"
rm -rf "$OUT"; mkdir -p "$OUT"

"${PYTHON:-python3}" -m venv "$OUT/venv"
"$OUT/venv/bin/pip" install -q -r requirements.txt
cp -R app "$OUT/app"  # il database di prova non deve toccare quello locale
(cd "$OUT" && SECRET_KEY=prova ALGORITHM=HS256 exec venv/bin/uvicorn app.main:app --port 8000 >server.log 2>&1) &
SERVER=$!
trap 'kill $SERVER' EXIT
curl -sf --retry 30 --retry-connrefused --retry-delay 1 http://localhost:8000/docs -o /dev/null
curl -sf http://localhost:8000/register -H 'Content-Type: application/json' \
  -d '{"email":"prova@example.com","name":"Prova","password":"prova-1234"}'

PHONE="${PHONE:-$(xcrun simctl list devices available -j | python3 -c '
import json, sys
phones = [d for k, v in json.load(sys.stdin)["devices"].items() if "iOS" in k for d in v if d["name"].startswith("iPhone")]
print(phones[-1]["udid"])')}"
xcodebuild test -project ios/RunAsOne.xcodeproj -scheme RunAsOne -destination "id=$PHONE" \
  -derivedDataPath "$OUT/build" -resultBundlePath "$OUT/prova.xcresult" 2>&1 | tee "$OUT/xcodebuild.log" | grep -E "error:|warning: |Test Case|\*\*" || FAILED=1
xcrun xcresulttool export attachments --path "$OUT/prova.xcresult" --output-path "$OUT/schermate" || true
[ -z "${FAILED:-}" ] || { grep -v '^INFO\|200 OK' "$OUT/server.log" | tail -30; exit 1; }

python3 ios/ci/controlla.py
