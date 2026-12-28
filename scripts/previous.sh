#!/usr/bin/env bash
# Read an earlier version from this repository's own published releases.
set -euo pipefail
case "$VARIANT" in stable|insiders) ;; *) exit 2 ;; esac
version=$(node -p 'require("./package.json").version')
tags=$(gh release list --exclude-drafts --exclude-pre-releases --limit 100 --json tagName)
tag=$(jq -r --arg current "$version" '
  ($current|split(".")|map(tonumber)) as $now |
  [.[] | .tagName | select(test("^v[0-9]+[.][0-9]+[.][0-9]+$")) |
    {name: ., parts:(.[1:]|split(".")|map(tonumber))} | select(.parts < $now)] |
  max_by(.parts).name // empty' <<< "$tags")
if [[ -z "$tag" ]]; then
  echo '::notice::No earlier stable release. Skipping binary rollback only.'
  echo 'Binary rollback skipped because no previous release exists.' >> "$GITHUB_STEP_SUMMARY"
  exit 0
fi
asset="ViChat-${tag#v}-$VARIANT.vsix"
base=$(mktemp -d)
gh release download "$tag" --pattern "$asset" --dir "$base"
mv "$base/$asset" "$RUNNER_TEMP/previous.vsix"
echo "Baseline $tag ($VARIANT)" >> "$GITHUB_STEP_SUMMARY"
