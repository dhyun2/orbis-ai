#!/bin/bash
set -eu
export PATH="$HOME/.local/bin:/usr/local/bin:/opt/homebrew/bin:$PATH"
cd -P "$(dirname "$0")"
app="$PWD/release/AI Studio-darwin-$(uname -m)/AI Studio.app"
if [[ "$(uname -m)" == "x86_64" ]]; then app="$PWD/release/AI Studio-darwin-x64/AI Studio.app"; fi
if [[ -d "$app" ]]; then
  exec /usr/bin/open "$app"
fi
if [[ ! -d node_modules/electron ]]; then npm ci; fi
exec npm start
