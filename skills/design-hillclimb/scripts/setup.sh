#!/usr/bin/env bash
# setup.sh : install the harness's one dependency (playwright-core, driving the system Chrome)
# into the durable hillclimb home, outside any site's package.json. Idempotent.
set -euo pipefail
HOME_DIR="${DESIGN_HC_HOME:-$HOME/.cache/design-hillclimb}"
PW_VERSION=1.56.1
if [ -f "$HOME_DIR/tools/node_modules/playwright-core/package.json" ] &&
   grep -q "\"version\": \"$PW_VERSION\"" "$HOME_DIR/tools/node_modules/playwright-core/package.json"; then
  echo "playwright-core $PW_VERSION ready in $HOME_DIR/tools"
else
  mkdir -p "$HOME_DIR/tools"
  npm install --prefix "$HOME_DIR/tools" --no-save --no-audit --no-fund "playwright-core@$PW_VERSION" >/dev/null
  echo "installed playwright-core $PW_VERSION into $HOME_DIR/tools"
fi
# The browser is the system Chrome or Chromium that lib.mjs finds; DESIGN_HC_CHROME overrides it.
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
CHROME=$(node --input-type=module -e "import { CHROME } from '$SCRIPT_DIR/lib.mjs'; console.log(CHROME ?? '')")
[ -n "$CHROME" ] && [ -x "$CHROME" ] || { echo "no Chrome or Chromium found; install one or set DESIGN_HC_CHROME" >&2; exit 1; }
echo "chrome: $CHROME"
