#!/usr/bin/env bash
# Portable TRUST & INTEGRITY — Zenith Edition audit runner for any repository.
# Combines `meow-joy trust scan`, Joyzoning `check`, `docs-check`, and structured reporting.
set -euo pipefail

TARGET="."
MODE="full-audit"
AUDIENCE="engineering"
SAVE_FLAG="--save"
OUT_DIR=""
MEOW_BIN="${MEOW_JOY_BIN:-meow-joy}"

usage() {
  cat <<'EOF'
Usage: run-trust-audit.sh [options]
  --target <path>       Target repository to audit (default: .)
  --mode <mode>         full-audit|red-team|harden|deep-review|verify|workspace-hygiene|supply-chain|resilience|trust-report|continuous-assurance
  --audience <type>     engineering|executive|public (default: engineering)
  --no-save             Do not persist scan to external trust ledger
  --out-dir <dir>       Write JSON scan + Markdown assurance report into <dir>
  --bin <path>          Path to meow-joy binary (default: meow-joy on PATH)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET="$2"; shift 2 ;;
    --mode) MODE="$2"; shift 2 ;;
    --audience) AUDIENCE="$2"; shift 2 ;;
    --no-save) SAVE_FLAG=""; shift ;;
    --out-dir) OUT_DIR="$2"; shift 2 ;;
    --bin) MEOW_BIN="$2"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage; exit 2 ;;
  esac
done

if ! command -v "$MEOW_BIN" >/dev/null 2>&1; then
  echo "[trust-audit] error: '$MEOW_BIN' not found on PATH (set MEOW_JOY_BIN or --bin)" >&2
  exit 2
fi

echo "==> [1/3] Running TRUST & INTEGRITY scan (mode=$MODE) on $TARGET"
SCAN_ARGS=(trust scan "$TARGET" --mode "$MODE")
if [[ -n "$SAVE_FLAG" ]]; then
  SCAN_ARGS+=("$SAVE_FLAG")
fi

if [[ -n "$OUT_DIR" ]]; then
  mkdir -p "$OUT_DIR"
  "$MEOW_BIN" "${SCAN_ARGS[@]}" --format json > "$OUT_DIR/trust-scan.json" || true
  "$MEOW_BIN" trust report "$TARGET" --audience "$AUDIENCE" --out "$OUT_DIR/trust-report-$AUDIENCE.md" || true
  echo "[trust-audit] wrote $OUT_DIR/trust-scan.json and $OUT_DIR/trust-report-$AUDIENCE.md"
else
  "$MEOW_BIN" "${SCAN_ARGS[@]}" || true
fi

echo "==> [2/4] Running §43 Automated Zenith Review Gate"
"$MEOW_BIN" trust zenith-review "$TARGET" || true

echo "==> [3/4] Running Workspace Engineering Check (Joyzoning + Repo Rot)"
"$MEOW_BIN" check "$TARGET" --rot --format compact || true

echo "==> [4/4] Running Documentation Sovereignty Check"
"$MEOW_BIN" docs-check "$TARGET" || true
