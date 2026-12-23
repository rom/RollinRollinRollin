#!/usr/bin/env bash
# Rebuilds web/static/vendor and the fonts from npm. Only needed to update
# them: the results are part of the repository. Needs npm and network access.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd); tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT; cd "$tmp"
npm init -y >/dev/null
npm install --ignore-scripts=false three@0.188.0 esbuild@0.28.2 @fontsource/lilita-one @fontsource-variable/baloo-2 >/dev/null
cat > entry.js <<'JS'
export * from 'three';
export { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
export { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
export { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
export { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
export { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
export { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
JS
npx esbuild entry.js --bundle --minify --format=esm --outfile="$root/web/static/vendor/three.bundle.min.js"
cp node_modules/three/LICENSE "$root/web/static/vendor/three.LICENSE"
f=$root/web/static/assets/fonts
cp node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2 "$f/lilita-one.woff2"
cp node_modules/@fontsource-variable/baloo-2/files/baloo-2-latin-wght-normal.woff2 "$f/baloo-2.woff2"
