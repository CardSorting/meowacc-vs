#!/usr/bin/env bash
# [LAYER: UI]
# Post-documentation-phase versioned visual trigger, deterministic Tier-2 SVG fallback,
# and non-destructive archive-and-seal sweeper.
# Usage:
#   bash .agents/skills/visual-docs/scripts/trigger-visual-docs.sh --target /path/to/repo --plan-only
#   bash .agents/skills/visual-docs/scripts/trigger-visual-docs.sh --target /path/to/repo --fallback-render /path/to/repo/docs/visuals [--version v1.0.0] [--theme dark|light] [--spec plates.json] [--sweep-apply] [--include-orphans] [--archive-dir /path/to/archive]

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../../../.." && pwd)"

TARGET="."
OUT_DIR=""
SPEC_FILE=""
THEME="dark"
VERSION=""
PLAN_ONLY=0
CONFIG_FILE=""
SWEEP_APPLY=0
INCLUDE_ORPHANS=0
ARCHIVE_DIR=""
REASON="post-doc-phase-visual-sweep"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET="$2"; shift 2 ;;
    --fallback-render) OUT_DIR="$2"; shift 2 ;;
    --spec) SPEC_FILE="$2"; shift 2 ;;
    --theme) THEME="$2"; shift 2 ;;
    --version) VERSION="$2"; shift 2 ;;
    --config) CONFIG_FILE="$2"; shift 2 ;;
    --archive-dir) ARCHIVE_DIR="$2"; shift 2 ;;
    --reason) REASON="$2"; shift 2 ;;
    --plan-only) PLAN_ONLY=1; shift ;;
    --sweep-apply) SWEEP_APPLY=1; shift ;;
    --include-orphans) INCLUDE_ORPHANS=1; shift ;;
    -h|--help)
      sed -n '2,7p' "$0"
      exit 0
      ;;
    *)
      echo "[visual-docs] unknown option: $1" >&2
      exit 2
      ;;
  esac
done

resolve_meow_joy() {
  if [[ -n "${MEOW_JOY_BIN:-}" && -x "${MEOW_JOY_BIN}" ]]; then
    echo "${MEOW_JOY_BIN}"
  elif [[ -x "${REPO_ROOT}/target/release/meow-joy" ]]; then
    echo "${REPO_ROOT}/target/release/meow-joy"
  elif [[ -x "${REPO_ROOT}/target/debug/meow-joy" ]]; then
    echo "${REPO_ROOT}/target/debug/meow-joy"
  elif command -v meow-joy >/dev/null 2>&1; then
    command -v meow-joy
  else
    echo "[visual-docs] error: meow-joy binary not found. Build with: cargo build --release --manifest-path \"${REPO_ROOT}/Cargo.toml\"" >&2
    exit 2
  fi
}

BIN="$(resolve_meow_joy)"

DOCS_ARGS=(docs-check "${TARGET}")
PLAN_ARGS=(visual plan "${TARGET}" --json)
if [[ -n "${CONFIG_FILE}" ]]; then
  DOCS_ARGS+=(--config "${CONFIG_FILE}")
  PLAN_ARGS+=(--config "${CONFIG_FILE}")
fi

echo "[visual-docs] Step 1: Verifying documentation sovereignty on ${TARGET}..." >&2
if ! "${BIN}" "${DOCS_ARGS[@]}" >&2; then
  echo "[visual-docs] docs-check did not pass yet; fix documentation errors before finalizing visuals." >&2
  exit 1
fi

if [[ "${PLAN_ONLY}" -eq 1 ]]; then
  echo "[visual-docs] Step 2: Emitting grounded VisualPlan JSON (Tier-1 AI briefs + Tier-2 SVG / Tier-4 Mermaid fallbacks)..." >&2
  "${BIN}" "${PLAN_ARGS[@]}"
  exit 0
fi

if [[ -n "${OUT_DIR}" ]]; then
  echo "[visual-docs] Step 2 (Tier-2 Deterministic Fallback): Rendering versioned 16:9 SVG plates into ${OUT_DIR} (theme=${THEME})..." >&2
  RENDER_ARGS=(visual render --out "${OUT_DIR}" --theme "${THEME}" --guide)
  if [[ -n "${VERSION}" ]]; then
    RENDER_ARGS+=(--version "${VERSION}")
  fi
  if [[ -n "${SPEC_FILE}" ]]; then
    RENDER_ARGS+=(--spec "${SPEC_FILE}")
  else
    RENDER_ARGS+=(--target "${TARGET}")
  fi
  "${BIN}" "${RENDER_ARGS[@]}"
fi

SWEEP_ARGS=(visual sweep "${TARGET}" --reason "${REASON}")
VERIFY_ARGS=(visual verify-archive "${TARGET}")
if [[ -n "${ARCHIVE_DIR}" ]]; then
  SWEEP_ARGS+=(--archive-dir "${ARCHIVE_DIR}")
  VERIFY_ARGS+=(--archive-dir "${ARCHIVE_DIR}")
fi
if [[ "${INCLUDE_ORPHANS}" -eq 1 ]]; then
  SWEEP_ARGS+=(--include-orphans)
fi
if [[ "${SWEEP_APPLY}" -eq 1 ]]; then
  SWEEP_ARGS+=(--apply)
  echo "[visual-docs] Step 3: Archiving & cryptographically sealing superseded docs/visuals (never deleting)..." >&2
  "${BIN}" "${SWEEP_ARGS[@]}"
  echo "[visual-docs] Step 4: Verifying sealed archive Merkle roots & read-only integrity..." >&2
  "${BIN}" "${VERIFY_ARGS[@]}"
else
  echo "[visual-docs] Step 3 (Dry-Run): Checking for superseded docs/visuals eligible for archive sealing..." >&2
  "${BIN}" "${SWEEP_ARGS[@]}"
fi

echo "[visual-docs] Step 5: Re-verifying docs-check..." >&2
"${BIN}" "${DOCS_ARGS[@]}"
