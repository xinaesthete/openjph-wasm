# openjph-wasm

A WebAssembly build of [OpenJPH](https://github.com/aous72/OpenJPH) (HTJ2K /
JPEG 2000 Part 15) exposing **both encode and decode**, with **full
multi-component support** — including independent components, which is what
volumetric (z-as-components) imagery needs.

## Why this exists

The widely-used `@cornerstonejs/codec-openjph` npm package is a frozen wrapper
(~2 years stale at the time of writing) that **cannot round-trip independent
multi-component data**: it silently keeps component 0 and replicates it across
all output components, losing planes 1..N. That is a limitation of *that
wrapper*, not of OpenJPH — current OpenJPH (0.33.x, very actively developed)
decodes multi-component data correctly.

`openjph-wasm` builds OpenJPH's current source itself, adds an encode wrapper,
and exposes a small typed API so volumetric / multi-plane HTJ2K chunks can be
encoded and decoded faithfully.

## Install / build

OpenJPH is vendored as a git submodule and compiled with the official
`emscripten/emsdk` Docker image (no local emsdk needed):

```bash
git submodule update --init --recursive
npm install
npm run build          # builds the wasm (Docker) then the TS
npm test               # round-trips single- and multi-component data
```

## Usage

```ts
import { encode, decode } from "openjph-wasm";

// `data` is planar, component-major: data[(c*height + y)*width + x]
const codestream = await encode({ data, width, height, components, reversible: true });

const img = await decode(codestream);
// img.components, img.width, img.height, img.bitDepth, img.isSigned
// img.data — planar, component-major typed array
```

`components` map naturally to z-planes of a volumetric chunk. Lossless uses the
reversible 5/3 transform; pass `{ reversible: false, quality }` for irreversible
9/7.

`openjphVersion` (exported) reports the OpenJPH version the package was built
from; `CHANGELOG.md` lists it for every release.

## Releasing

Versions follow semver for **this package's API**, independent of OpenJPH's
numbering: an OpenJPH bump with no API change is a patch; new options are a
minor. Builds use a pinned `emscripten/emsdk` image (see `build.sh`) so a given
commit always produces the same wasm.

1. Land changes on `main` with entries under `## Unreleased` in `CHANGELOG.md`.
2. On an up-to-date, clean `main`:
   ```bash
   npm version patch   # or minor / major
   git push --follow-tags
   ```
   `npm version` bumps `package.json` + lockfile, moves the Unreleased entries
   under the new version (refusing if there are none), commits, and tags `vX.Y.Z`.
3. The tag triggers `.github/workflows/release.yml`, which builds, tests and
   **stages** the release on npm with provenance, and drafts a GitHub release
   from the changelog.
4. Approve it (needs 2FA and npm 11 with `npm stage`, e.g. 11.19.1, which needs Node ≥ 20.17):
   ```bash
   npm stage list openjph-wasm
   npm stage approve <id>
   ```
   then publish the draft GitHub release. Publishing from a laptop is
   deliberately not supported
   (`publishConfig.provenance` requires CI).

## License

BSD-2-Clause, matching OpenJPH. See `LICENSE`.
