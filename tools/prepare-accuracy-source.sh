#!/usr/bin/env bash
# Private review only. Run from the repository root with the emsdk environment loaded.
set -euo pipefail
umask 077
rapfi=${1:?Rapfi root}
pygomo=${2:?PyGomo checkout}
recipe=${3:?GomokuBoardSite/engine/build.sh}
case ${4:-} in
  '') manifest=tools/accuracy-build.sha256 ;;
  --candidate) manifest=tools/accuracy-release.sha256 ;;
  *) echo 'Optional fourth argument must be --candidate' >&2; exit 2 ;;
esac
build=$(sha256sum "$manifest" | cut -c1-12)
pin=151bf43f5719aecdb979005db12bcbd2416db648
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
src="$work/accuracy-$build"
mkdir -p "$src"/{rapfi,libgomo}
tar -C "$rapfi" --exclude=Rapfi/build --exclude=Rapfi/docs --exclude=Rapfi/features \
  --exclude=Rapfi/TODO.md --exclude=Rapfi/instruction.md -cf - Rapfi AUTHORS Copying.txt Readme.md \
  gomoku-portal-ui-distribute/{Model20260727-V0-FreshValue.bin,config.toml} | tar -C "$src/rapfi" -xf -
python3 tools/accuracy-counters.py "$src/rapfi"
git -C "$pygomo" archive "$pin" CMakeLists.txt CMakePresets.json LICENSE README.md \
  apps bindings cmake examples include src tests third_party scripts/build-classic-worker.mjs | tar -C "$src/libgomo" -xf -
(cd "$src/rapfi/gomoku-portal-ui-distribute" && echo '43df37edecf24ec434b9b966775bf43aba135e1ae3f69bf0a1b5aed169ee4713  Model20260727-V0-FreshValue.bin' | sha256sum -c -)
# Keep notices outside the engine trees so they cannot affect either build.
sdk=$(dirname "$(realpath "$(command -v emcc)")")
mkdir -p "$src/notices/emscripten"
(cd "$sdk" && cp --parents LICENSE AUTHORS system/lib/libc/musl/COPYRIGHT \
  system/lib/{libcxx,libcxxabi,compiler-rt}/LICENSE.TXT "$src/notices/emscripten/")
pool="$src/rapfi/Rapfi/external/thread-pool/include/BS_thread_pool.hpp"
grep -Fq 'Copyright (c) 2024 Barak Shoshany. Licensed under the MIT license.' "$pool"
{
  echo 'BS::thread_pool https://github.com/bshoshany/thread-pool'
  echo 'Copyright (c) 2024 Barak Shoshany'
  echo
  awk '/^Permission is hereby granted/{copy=1} copy{print} /^THE SOFTWARE\.$/{exit}' "$sdk/LICENSE"
} > "$src/notices/thread-pool-MIT.txt"
grep -Fxq 'THE SOFTWARE.' "$src/notices/thread-pool-MIT.txt"
cp "$recipe" "$src/build.sh"
cp "$src/rapfi/Copying.txt" "$src/LICENSE"
sed "s/@BUILD@/$build/g" tools/accuracy-notices.md > "$src/NOTICE.md"
if [[ ${4:-} == --candidate ]]; then
  # Keep preload offsets fixed. Blank only the private, commented-out alternate model path.
  python3 - "$src/rapfi/gomoku-portal-ui-distribute/config.toml" <<'PYTHON'
from pathlib import Path
import re, sys
p = Path(sys.argv[1])
clean, n = re.subn(rb'(?m)^# binary_file = "/run/media/[^\r\n]+',
                   lambda m: b'#'.ljust(len(m[0])), p.read_bytes())
if n != 1 or b'/run/media/' in clean:
    raise SystemExit('Unexpected private model configuration')
p.write_bytes(clean)
PYTHON
  echo >> "$src/NOTICE.md"
  echo 'On 2026-12-14 Play3CR removed a local path from a configuration comment.' >> "$src/NOTICE.md"
fi
(cd "$src" && cp --parents libgomo/LICENSE libgomo/third_party/{doctest/LICENSE.txt,ftxui/LICENSE} \
  rapfi/Rapfi/external/{cpptoml/LICENSE,cxxopts/LICENSE,flat.hpp/LICENSE.md,libnpy/LICENSE,lz4/LICENSE,zip/UNLICENSE,zip/src/miniz.h} notices/)
# Include the SPA source closure. From the server take only what the client build or its types use (LICENSING.md).
git ls-files -z --cached -- client-v2/src | tar -cf - --null -T - | tar -C "$src" -xf -
cp --parents client-v2/src/{accuracy.tsx,accuracy-score.ts} "$src"
cp --parents LICENSING.md client-v2/{LICENSE,index.html,package.json,package-lock.json,tsconfig.json,vite.config.ts} \
  public/js/engine/engine.worker.js tools/accuracy-counters.py server/v2/shell.js \
  server/contracts/{rankings,common}.js server/managers/rules.js public/assets/photos/CREDITS.md "$src"
cp tools/accuracy-client-notices.md "$src/notices/"
# The Pexels photo is not ours to relicense. The live site keeps it, the archive gets neutral images.
node tools/accuracy-placeholders.js "$src/client-v2"
stamp=$(git rev-parse --short HEAD)
if [[ -n $(git status --porcelain -- client-v2) ]]; then stamp+=-dirty; fi
echo "$stamp" > "$src/client-stamp"
cat > "$src/rebuild-client.sh" <<'CLIENT'
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/client-v2"
stamp=$(cat ../client-stamp)
[[ "$stamp" =~ ^[0-9a-f]+(-dirty)?$ ]]
# Vite normally asks Git for the footer label. A source archive has no .git directory.
sed "s/^const COMMIT = .*/const COMMIT = '$stamp';/" vite.config.ts > vite.archive.config.ts
grep -Fq "const COMMIT = '$stamp';" vite.archive.config.ts
npm ci --no-audit --no-fund
node --input-type=module -e 'import {build} from "vite"; await build({configFile:"vite.archive.config.ts",build:{license:{fileName:"THIRD-PARTY.md"}}})'
test -s dist/THIRD-PARTY.md
CLIENT
(emcc --version; cmake --version; ninja --version; node --version; npm --version; echo "PyGomo $pin") > "$src/versions"
cp "$manifest" "$src/SHA256SUMS"
cat > "$src/rebuild.sh" <<'BUILD'
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export CMAKE_BUILD_PARALLEL_LEVEL=${CMAKE_BUILD_PARALLEL_LEVEL:-4}
GOMOKU_ENGINE_DIR="$PWD/output" bash build.sh "$PWD/rapfi"
(cd libgomo && cmake --preset wasm && cmake --build --preset wasm && node scripts/build-classic-worker.mjs)
cp libgomo/build/wasm/{gomo.wasm,gomo.js,worker_transport.js} libgomo/apps/gomo-cli/examples/rapfi-v3.ext output/
(cd output && sha256sum -c ../SHA256SUMS)
BUILD
(cd "$src" && find . -type f ! -path './SOURCE.sha256' -print0 | LC_ALL=C sort -z | xargs -0 sha256sum > SOURCE.sha256)
tar -C "$work" -czf "$work/review.tar.gz" "accuracy-$build"
mkdir "$work/clean"
tar -C "$work/clean" -xzf "$work/review.tar.gz"
(cd "$work/clean/accuracy-$build" && sha256sum --quiet -c SOURCE.sha256 && bash rebuild.sh)
if [[ ${4:-} == --candidate ]]; then
  (cd "$work/clean/accuracy-$build" && bash rebuild-client.sh)
  if grep -rFl '/run/media/' "$src" "$work/clean/accuracy-$build/output"; then
    echo "Found a private path in review files" >&2
    exit 1
  fi
fi
dest="${XDG_DATA_HOME:-$HOME/.local/share}/gomoku-vn"
mkdir -p "$dest"
archive="$dest/accuracy-$build-$(sha256sum "$work/review.tar.gz" | cut -c1-12).tar.gz"
cp "$work/review.tar.gz" "$archive"
sha256sum "$archive"
if [[ ${4:-} == --candidate ]]; then
  # Prepare the offer privately. Never install into a served directory here.
  stage=$(mktemp -d "$dest/review-$build-XXXXXXXX")
  cp "$archive" "$stage/source.tar.gz"
  cp -R "$src"/{LICENSE,NOTICE.md,notices,SHA256SUMS} "$stage/"
  cp "$work/clean/accuracy-$build/client-v2/dist/THIRD-PARTY.md" "$stage/notices/browser.md"
  (cd "$stage" && sha256sum source.tar.gz > source.sha256)
  mkdir -p "$stage/engines"
  cp -R "$work/clean/accuracy-$build/output" "$stage/engines/$build"
  echo "Private review directory $stage"
fi
