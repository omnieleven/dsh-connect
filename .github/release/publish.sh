#!/usr/bin/env bash
# Only this job can write to GitHub. Never execute the downloaded artifact.
set -euo pipefail

[[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ "$COMMIT" =~ ^[0-9a-f]{40}$ ]]
[[ "$MANIFEST" =~ ^[0-9a-f]{64}$ ]]
[[ -z "$EXPECTED" || "$EXPECTED" == "$MANIFEST" ]]
version=${TAG#v}
files=("dsh-connect-$version.tgz" "dsh-connect-$version.zip" "dsh-connect-web-$version.zip")
title="DSH Connect $TAG"
export GH_REPO="$GITHUB_REPOSITORY"

verify_files() (
  cd "$1"
  test "$(find . -mindepth 1 | wc -l)" -eq 4
  for file in "${files[@]}" SHA256SUMS; do
    test -f "$file" && test ! -L "$file" || exit 1
  done
  printf '%s  SHA256SUMS\n' "$MANIFEST" | sha256sum -c -
  sha256sum "${files[@]}" | cmp - SHA256SUMS
)
verify_tag() {
  test "$(gh api "repos/$GH_REPO/commits/$TAG" --jq .sha)" = "$COMMIT"
}
verify_files assets
verify_tag

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
notes=.github/release/notes.md
# A dispatch can target a previous tag. Its notes must match the tag.
if [ "$(head -n 1 "$notes")" = "# $title" ]; then
  cat "$notes" > "$tmp/notes.md"
else
  printf '# %s\n\n[Release notes](%s/%s/blob/%s/RELEASE.md) · [版本说明](%s/%s/blob/%s/RELEASE.zh-CN.md)\n' \
    "$title" "$GITHUB_SERVER_URL" "$GH_REPO" "$TAG" "$GITHUB_SERVER_URL" "$GH_REPO" "$TAG" > "$tmp/notes.md"
fi
{
  printf '\n## SHA-256\n\n```text\n'
  cat assets/SHA256SUMS
  printf '```\n'
} >> "$tmp/notes.md"

# Never replace an existing asset or retarget a tag. A retry can complete
# an interrupted draft from this workflow when every existing file matches.
release_info() {
  gh release view "$TAG" --json tagName,name,isDraft,assets,author,body > "$tmp/release.json"
}
if ! release_info 2>"$tmp/error"; then
  gh release create "$TAG" --verify-tag --draft --title "$title" --notes-file "$tmp/notes.md"
  release_info
fi
jq -e --arg tag "$TAG" --arg title "$title" \
  '.tagName == $tag and .name == $title' "$tmp/release.json" > /dev/null
draft=$(jq -r .isDraft "$tmp/release.json")
if [ "$draft" = true ]; then
  jq -e --rawfile notes "$tmp/notes.md" \
    '(.author.login == "github-actions[bot]" or .author.login == "github-actions") and
    ((.body | gsub("\r"; "") | rtrimstr("\n")) == ($notes | rtrimstr("\n")))' \
    "$tmp/release.json" > /dev/null
  missing=()
  for file in "${files[@]}" SHA256SUMS; do
    if ! jq -e --arg f "$file" 'any(.assets[]; .name == $f)' "$tmp/release.json" > /dev/null; then
      missing+=("assets/$file")
    fi
  done
  if (( ${#missing[@]} )); then gh release upload "$TAG" "${missing[@]}"; fi
fi
release_info
jq -e --argjson expected "$(printf '%s\n' "${files[@]}" SHA256SUMS | jq -R . | jq -s .)" \
  '([.assets[].name] | sort) == ($expected | sort)' "$tmp/release.json" > /dev/null
gh release download "$TAG" --dir "$tmp/download"
verify_files "$tmp/download"
verify_tag
if [ "$draft" = true ]; then gh release edit "$TAG" --draft=false; fi
gh release view "$TAG" --json url,isDraft | jq -er 'select(.isDraft == false) | .url' | tee -a "$GITHUB_STEP_SUMMARY"
