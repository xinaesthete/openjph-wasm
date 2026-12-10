# Changelog

All notable changes to `openjph-wasm`. Versions follow [semver](https://semver.org)
for *this package's* API; each release notes the OpenJPH version it bundles.
See "Releasing" in the README for how entries move from Unreleased to a version.

## Unreleased

## 0.1.1 - 2026-12-10

- Update bundled OpenJPH 0.30.1 → **0.33.0**. Picks up upstream security
  fixes (CVE-2026-111151; NLT marker parsing overflow and uninitialised reads;
  DFS-lookup null dereference) and graceful decoding of truncated codestreams.
  No API changes.
- New `openjphVersion` export reporting the bundled OpenJPH version.
- Builds now use a pinned Emscripten image (`emscripten/emsdk:7.0.4`), so
  releases are reproducible.
- Releases are built, tested and published from CI with npm provenance.

## 0.1.0 - 2026-06-27

- Initial release. Bundles OpenJPH **0.30.1**. Multi-component HTJ2K
  `encode`/`decode` with baseline and SIMD wasm builds.
