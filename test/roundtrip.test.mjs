import { test } from "node:test";
import assert from "node:assert/strict";
import { decode, encode } from "../dist/index.js";

// Build a deterministic multi-component (volumetric) plane stack where each
// component is DISTINCT — this is exactly what the stale cornerstone build
// corrupts (it keeps component 0 and replicates it).
function makeVolume(width, height, components) {
  const data = new Uint16Array(components * width * height);
  for (let c = 0; c < components; c++)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        data[(c * height + y) * width + x] = (c * 1000 + y * width + x) & 0xffff;
  return data;
}

test("single-component lossless round-trip", async () => {
  const width = 32, height = 24, components = 1;
  const data = makeVolume(width, height, components);
  const cs = await encode({ data, width, height, components, reversible: true });
  assert.ok(cs.length > 0, "produced a codestream");
  const out = await decode(cs);
  assert.equal(out.components, 1);
  assert.equal(out.width, width);
  assert.equal(out.height, height);
  assert.deepEqual(Array.from(out.data), Array.from(data));
});

test("multi-component (volumetric) lossless round-trip — distinct planes survive", async () => {
  const width = 32, height = 24, components = 4;
  const data = makeVolume(width, height, components);
  const cs = await encode({ data, width, height, components, reversible: true });
  const out = await decode(cs);
  assert.equal(out.components, components, "all components decoded");
  assert.equal(out.width, width);
  assert.equal(out.height, height);
  assert.deepEqual(Array.from(out.data), Array.from(data),
    "every plane round-trips (no component-0 replication)");

  // Explicitly assert the planes are NOT identical (the cornerstone failure mode).
  const plane0 = out.data.slice(0, width * height);
  const plane1 = out.data.slice(width * height, 2 * width * height);
  assert.notDeepEqual(Array.from(plane0), Array.from(plane1),
    "planes are distinct, not replicated");
});
