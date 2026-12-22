#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export COPYFILE_DISABLE=1
mkdir -p .cache dist
out="$PWD/dist"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
if (( !$# )); then set -- darwin-arm64 darwin-x64 win-x64 linux-x64; fi
for platform in "$@"; do
  base=node-v24.24.0-$platform
  case "$platform" in
    darwin-arm64|darwin-x64) archive=$base.tar.gz ;;
    win-x64) archive=$base.zip ;;
    linux-x64) archive=$base.tar.xz ;;
    *) exit 2 ;;
  esac
  file=.cache/$archive
  if [[ ! -f "$file" ]]; then
    curl -fSL "https://nodejs.org/dist/v24.24.0/$archive" -o "$file.tmp"
    mv "$file.tmp" "$file"
  fi
  (cd .cache; grep -F "  $archive" ../scripts/node-sha256.txt | shasum -a 256 -c -)
  dest=$work/$platform/cityu-chat-api
  mkdir -p "$dest/runtime" "$dest/src"
  cp LICENSE README.md "$dest/"
  cp src/api.mjs src/manual*.mjs src/manual.js src/manual.html "$dest/src/"
  mkdir "$dest/extension"
  cp extension/manifest.json extension/*.js extension/panel.html "$dest/extension/"
  if [[ $platform == win-x64 ]]; then
    unzip -p "$file" "$base/node.exe" > "$dest/runtime/node.exe"
    unzip -p "$file" "$base/LICENSE" > "$dest/runtime/LICENSE"
    perl -pe 's/\r?\n/\r\n/' Start.cmd > "$dest/Start.cmd"
  else
    tar -xOf "$file" "$base/bin/node" > "$dest/runtime/node"
    tar -xOf "$file" "$base/LICENSE" > "$dest/runtime/LICENSE"
    cp Start.command "$dest/"
    chmod +x "$dest/runtime/node" "$dest/Start.command"
  fi
  name=cityu-chat-api-$platform.zip
  (cd "$work/$platform"; zip -q -X -r "$name" cityu-chat-api -x '*.DS_Store' '*__MACOSX*')
  mv "$work/$platform/$name" "$out/"
done
(cd dist; shasum -a 256 cityu-chat-api-*.zip > SHA256SUMS)
