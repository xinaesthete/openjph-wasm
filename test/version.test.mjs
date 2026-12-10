import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openjphVersion } from "../dist/index.js";

test("openjphVersion matches the vendored OpenJPH headers", () => {
  const header = readFileSync(
    new URL("../third_party/OpenJPH/src/core/openjph/ojph_version.h", import.meta.url), "utf8");
  const part = (n) => header.match(new RegExp(`OPENJPH_VERSION_${n}\\s+(\\d+)`))[1];
  assert.equal(openjphVersion, `${part("MAJOR")}.${part("MINOR")}.${part("PATCH")}`);
});
