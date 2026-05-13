#!/usr/bin/env node
// Retrofit yarn berry (v4) supply-chain hardening onto an existing project.
// Run from the root of the target project: `node path/to/this/fix.mjs`.
// Idempotent: only adds missing keys, never overwrites user values.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const cwd = process.cwd();
const pkgPath = join(cwd, "package.json");
const rcPath = join(cwd, ".yarnrc.yml");

if (!existsSync(pkgPath)) {
  console.error("No package.json in current directory. Run this from your project root.");
  process.exit(1);
}

// Values are valid YAML scalars. We write them as-is on the right of the
// colon, so quoting (e.g. "7d", "") must already be correct here.
const RC_DEFAULTS = {
  nodeLinker: "node-modules",
  enableScripts: "false",
  enableHardenedMode: "true",
  npmMinimalAgeGate: '"7d"',
  npmPreapprovedPackages: "[]",
  checksumBehavior: "throw",
  defaultSemverRangePrefix: '""',
  enableStrictSsl: "true",
};

function readTopLevelYamlKeys(text) {
  const out = new Set();
  for (const raw of text.split(/\r?\n/)) {
    if (!raw || raw.startsWith(" ") || raw.startsWith("\t") || raw.startsWith("#")) continue;
    const colon = raw.indexOf(":");
    if (colon < 0) continue;
    out.add(raw.slice(0, colon).trim());
  }
  return out;
}

let rcText = existsSync(rcPath) ? readFileSync(rcPath, "utf8") : "";
const existingKeys = readTopLevelYamlKeys(rcText);

const rcAdded = [];
let appended = rcText && !rcText.endsWith("\n") ? "\n" : "";
for (const [k, v] of Object.entries(RC_DEFAULTS)) {
  if (!existingKeys.has(k)) {
    appended += `${k}: ${v}\n`;
    rcAdded.push(`${k}: ${v}`);
  }
}
if (appended) writeFileSync(rcPath, rcText + appended);
else if (!existsSync(rcPath)) writeFileSync(rcPath, "");

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const pkgChanges = [];

pkg.engines ??= {};
if (!pkg.engines.node) {
  pkg.engines.node = ">=20";
  pkgChanges.push('engines.node = ">=20"');
}
if (!pkg.engines.yarn) {
  pkg.engines.yarn = ">=4.14";
  pkgChanges.push('engines.yarn = ">=4.14"');
}

if (!pkg.packageManager) {
  pkg.packageManager = "yarn@4.5.0";
  pkgChanges.push('packageManager = "yarn@4.5.0"');
}

pkg.devEngines ??= {};
if (!pkg.devEngines.packageManager) {
  pkg.devEngines.packageManager = {
    name: "yarn",
    version: ">=4.14",
    onFail: "error",
  };
  pkgChanges.push('devEngines.packageManager = yarn >=4.14 (onFail: error)');
}

writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

console.log("yarn hardening applied.\n");
if (rcAdded.length) {
  console.log(".yarnrc.yml: added " + rcAdded.length + " key(s):");
  for (const line of rcAdded) console.log("  " + line);
} else {
  console.log(".yarnrc.yml: already up to date.");
}
if (pkgChanges.length) {
  console.log("\npackage.json: added:");
  for (const c of pkgChanges) console.log("  " + c);
} else {
  console.log("package.json: already up to date.");
}

console.log("\nNext steps:");
console.log("  1. Requires yarn 4.14+. Check: yarn --version");
console.log("  2. Delete node_modules and yarn.lock, then reinstall to apply the new pins.");
console.log("  3. If a package needs lifecycle scripts (sharp, esbuild, etc.), enable it");
console.log("     per-package via dependenciesMeta.<pkg>.built: true in package.json.");
console.log("  4. To allowlist a package below the age gate, add it to");
console.log("     npmPreapprovedPackages in .yarnrc.yml.");
console.log("  5. devEngines.packageManager (via corepack) blocks npm/pnpm/bun from being used here.");
