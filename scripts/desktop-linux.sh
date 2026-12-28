#!/usr/bin/env bash
set -euo pipefail
openbox >"$RUNNER_TEMP/vichat-display.log" 2>&1 &
wm=$!
trap 'kill "$wm" 2>/dev/null || true' EXIT
flags=()
if [[ "$EXTENDED" == true ]]; then
  if [[ -f "$RUNNER_TEMP/previous.vsix" ]]; then
    flags+=("--previous=$RUNNER_TEMP/previous.vsix")
  fi
  flags+=(--zh --bridge="$PWD/.bridge")
fi
npm run test:desktop -- "$VARIANT" "${flags[@]}"
if [[ "$EXTENDED" == true && "$VARIANT" == stable ]]; then
  npm run test:desktop -- stable --minimum
fi
