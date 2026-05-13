#!/usr/bin/env node
// Retrofit npm supply-chain hardening onto an existing project.
// Run from the root of the target project: `node path/to/this/fix.mjs`.
// Idempotent: only adds missing keys, never overwrites user values.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const cwd = process.cwd();
const pkgPath = join(cwd, "package.json");
const npmrcPath = join(cwd, ".npmrc");

if (!existsSync(pkgPath)) {
  console.error("No package.json in current directory. Run this from your project root.");
  process.exit(1);
}

const NPMRC_DEFAULTS = {
  "save-exact": "true",
  "save-prefix": "",
  "min-release-age": "7",
  "ignore-scripts": "true",
  "engine-strict": "true",
  "audit-level": "moderate",
  "fund": "false",
  "package-lock": "true",
};

function parseNpmrc(text) {
  const out = new Map();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#") || line.startsWith(";")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    out.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
  }
  return out;
}

function serializeNpmrc(map) {
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
}

const existing = existsSync(npmrcPath)
  ? parseNpmrc(readFileSync(npmrcPath, "utf8"))
  : new Map();

const added = [];
for (const [k, v] of Object.entries(NPMRC_DEFAULTS)) {
  if (!existing.has(k)) {
    existing.set(k, v);
    added.push(`${k}=${v}`);
  }
}
writeFileSync(npmrcPath, serializeNpmrc(existing));

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const pkgChanges = [];

pkg.engines ??= {};
if (!pkg.engines.node) {
  pkg.engines.node = ">=20";
  pkgChanges.push('engines.node = ">=20"');
}
if (!pkg.engines.npm) {
  pkg.engines.npm = ">=11.10.0";
  pkgChanges.push('engines.npm = ">=11.10.0"');
}

pkg.devEngines ??= {};
if (!pkg.devEngines.packageManager) {
  pkg.devEngines.packageManager = {
    name: "npm",
    version: ">=11.10.0",
    onFail: "error",
  };
  pkgChanges.push('devEngines.packageManager = npm >=11.10.0 (onFail: error)');
}

writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

console.log("npm hardening applied.\n");
if (added.length) {
  console.log(".npmrc: added " + added.length + " key(s):");
  for (const line of added) console.log("  " + line);
} else {
  console.log(".npmrc: already up to date.");
}
if (pkgChanges.length) {
  console.log("\npackage.json: added:");
  for (const c of pkgChanges) console.log("  " + c);
} else {
  console.log("package.json: already up to date.");
}

console.log("\nNext steps:");
console.log("  1. Requires npm 11.10+ for min-release-age. Check: npm --version");
console.log("  2. Delete node_modules and package-lock.json, then reinstall to apply the new pins.");
console.log("  3. If a package needs build scripts (sharp, esbuild, etc.), run:");
console.log("       npm rebuild <package-name>");
console.log("     after install. npm has no per-package script allowlist.");
console.log("  4. devEngines.packageManager blocks pnpm/yarn/bun from being used here.");
