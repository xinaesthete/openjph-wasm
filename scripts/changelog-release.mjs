// Runs from the npm `version` lifecycle (i.e. during `npm version <bump>`):
// turns the "## Unreleased" section of CHANGELOG.md into the new version's
// section and opens a fresh, empty "## Unreleased" above it.
// With --check (the `preversion` hook) it only verifies there are Unreleased
// entries, so an empty changelog aborts before npm touches package.json.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const path = fileURLToPath(new URL("../CHANGELOG.md", import.meta.url));
const check = process.argv.includes("--check");
const version = process.env.npm_package_version;
if (!version) throw new Error("changelog-release: run via `npm version`");

const text = readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const m = text.match(/^## Unreleased\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
if (!m) throw new Error("changelog-release: no '## Unreleased' section in CHANGELOG.md");
if (!m[1].trim()) {
  console.error("changelog-release: '## Unreleased' is empty — add entries before releasing.");
  process.exit(1);
}
if (check) process.exit(0);

const date = new Date().toISOString().slice(0, 10);
writeFileSync(path, text.replace(/^## Unreleased\n/m,
  `## Unreleased\n\n## ${version} - ${date}\n`));
console.log(`CHANGELOG.md: released ${version}`);
