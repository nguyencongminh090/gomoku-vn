#!/usr/bin/env bash
# Stages the owner-approved package (2026-12-15) in a private directory. Publishing is a separate copy. A new pin needs
# a new approval. Pin the reviewed archive as the engine ID alone does not identify the SPA.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
build=72b5777a56c7
archive=dcb888e6851dab4110142882c853da2ae28d036eccacf393e2b030c242ce8b8a
browser=405607abc23e8d19b1e34d47c001be32419797ea5f8a2be7c600550f2ee7b73c
stage=$(realpath "${1:?provide the private review directory}")
base=$(dirname "$stage")
work=$(mktemp -d "$base/offer-$build-XXXXXXXX")
trap 'rm -rf "$work/extracted"' EXIT
out="$work/source/accuracy/$build/${archive:0:12}"
mkdir -p "$out" "$work/extracted"
cp "$stage/source.tar.gz" "$out/"
(cd "$out" && echo "$archive  source.tar.gz" > source.sha256 && sha256sum --quiet -c source.sha256)
tar -xzf "$out/source.tar.gz" -C "$work/extracted"
src="$work/extracted/accuracy-$build"
(cd "$src" && sha256sum --quiet -c SOURCE.sha256)
cmp "$src/SHA256SUMS" tools/accuracy-release.sha256
(cd "$stage/engines/$build" && sha256sum --quiet -c "$src/SHA256SUMS")
# Never offer mismatched integration sources under the same WASM identifier.
(cd "$src" && find client-v2/src public server tools -type f -print0) |
  while IFS= read -r -d '' file; do
    if [[ $file == client-v2/src/shared/assets/photos/home-hero-* ]]; then
      # Placeholders replace the Pexels photo. The original must never be in the offer.
      if cmp -s "$src/$file" "$file"; then echo "Photo found in archive: $file" >&2; exit 1; fi
    else
      cmp "$src/$file" "$file"
    fi
  done
cp "$src"/{LICENSE,NOTICE.md,SHA256SUMS} "$out/"
cp "$stage/notices/browser.md" "$src/notices/"
(cd "$src/notices" && echo "$browser  browser.md" | sha256sum --quiet -c -)
cp tools/accuracy-client-notices.md "$src/notices/"
tar -C "$src" --sort=name --mtime=@0 --owner=0 --group=0 -czf "$out/notices.tar.gz" notices
cat > "$out/index.html" <<HTML
<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Play3CR · Accuracy Check · $build</title>
<main>
<h1>Accuracy Check source</h1>
<p>Engine build $build, single and multi SIMD128. Source archive ${archive:0:12}.</p>
<p><a href="source.tar.gz" download>Download source</a> · <a href="source.sha256">SHA-256</a>
· <a href="SHA256SUMS">Engine hashes</a></p>
<p>Modified Rapfi and the Play3CR browser client are distributed under the <a href="LICENSE">GNU GPL v3</a> without warranty.
See the <a href="NOTICE.md">changes and build instructions</a> and
<a href="notices.tar.gz" download>third-party notices</a>.</p>
<p>Source access requires no account, engine lease or payment.
Service restrictions do not limit recipients’ rights under the GPL.</p>
</main></html>
HTML
(cd "$out" && sha256sum index.html LICENSE NOTICE.md SHA256SUMS source.tar.gz source.sha256 notices.tar.gz > checksums.txt)
echo "$out"
