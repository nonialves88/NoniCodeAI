#!/bin/sh
# Refaz mudancas.patch a partir de uma pasta montada e editada. Uso: opencode/patch.sh <pasta>
set -e
aqui=$(cd "$(dirname "$0")" && pwd)
cd "$1"
git add -A -N .
git diff --binary HEAD -- . ':(exclude)packages/desktop/crates/opencode-i18n/locales' ':(exclude)packages/core/src/nonicode/jarvis' ':(exclude)packages/core/src/nonicode/processo.ts' ':(exclude)packages/core/src/nonicode/copia.ts' ':(exclude)packages/desktop/apps/desktop/assets/icon-prod' ':(exclude)bun.lock' > "$aqui/mudancas.patch"
