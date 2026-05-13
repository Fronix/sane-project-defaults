#!/usr/bin/env node
// Retrofit pnpm supply-chain hardening onto an existing project.
// Run from the root of the target project: `node path/to/this/fix.mjs`.
// Idempotent: only adds missing keys, never overwrites user values.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const cwd = process.cwd();
const pkgPath = join(cwd, "package.json");
const npmrcPath = join(cwd, ".npmrc");
const workspacePath = join(cwd, "pnpm-workspace.yaml");

if (!existsSync(pkgPath)) {
  console.error("No package.json in current directory. Run this from your project root.");
  process.exit(1);
}

const NPMRC_DEFAULTS = {
  "save-exact": "true",
  "save-prefix": "",
  "ignore-scripts": "true",
  "auto-install-peers": "true",
  "strict-peer-dependencies": "true",
};

// Values are written as YAML literals (not quoted). All values here are
// plain scalars or flow-style empty lists so they roundtrip safely.
const WORKSPACE_DEFAULTS = {
  minimumReleaseAge: "10080",
  blockExoticSubdeps: "true",
  trustPolicy: "no-downgrade",
  onlyBuiltDependencies: "[]",
};

function parseKv(text) {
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

function serializeKv(map) {
  return [...map.entries()].map(([k, v]) => `${k}=${v}`).join("\n") + "\n";
}

// Minimal top-level YAML key reader. Only inspects lines of the form
// `key: value` at column 0. Good enough to avoid clobbering a user's
// existing config; nested blocks remain untouched.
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

const npmrcMap = existsSync(npmrcPath)
  ? parseKv(readFileSync(npmrcPath, "utf8"))
  : new Map();

const npmrcAdded = [];
for (const [k, v] of Object.entries(NPMRC_DEFAULTS)) {
  if (!npmrcMap.has(k)) {
    npmrcMap.set(k, v);
    npmrcAdded.push(`${k}=${v}`);
  }
}
writeFileSync(npmrcPath, serializeKv(npmrcMap));

const workspaceText = existsSync(workspacePath)
  ? readFileSync(workspacePath, "utf8")
  : "";
const existingKeys = readTopLevelYamlKeys(workspaceText);
const workspaceAdded = [];
let appended = workspaceText && !workspaceText.endsWith("\n") ? "\n" : "";
for (const [k, v] of Object.entries(WORKSPACE_DEFAULTS)) {
  if (!existingKeys.has(k)) {
    appended += `${k}: ${v}\n`;
    workspaceAdded.push(`${k}: ${v}`);
  }
}
if (appended) writeFileSync(workspacePath, workspaceText + appended);
else if (!existsSync(workspacePath)) writeFileSync(workspacePath, "");

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const pkgChanges = [];

pkg.engines ??= {};
if (!pkg.engines.node) {
  pkg.engines.node = ">=20";
  pkgChanges.push('engines.node = ">=20"');
}
if (!pkg.engines.pnpm) {
  pkg.engines.pnpm = ">=11";
  pkgChanges.push('engines.pnpm = ">=11"');
}

if (!pkg.packageManager) {
  pkg.packageManager = "pnpm@11.0.0";
  pkgChanges.push('packageManager = "pnpm@11.0.0"');
}

pkg.devEngines ??= {};
if (!pkg.devEngines.packageManager) {
  pkg.devEngines.packageManager = {
    name: "pnpm",
    version: ">=11",
    onFail: "error",
  };
  pkgChanges.push('devEngines.packageManager = pnpm >=11 (onFail: error)');
}

writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

console.log("pnpm hardening applied.\n");
if (npmrcAdded.length) {
  console.log(".npmrc: added " + npmrcAdded.length + " key(s):");
  for (const line of npmrcAdded) console.log("  " + line);
} else {
  console.log(".npmrc: already up to date.");
}
if (workspaceAdded.length) {
  console.log("\npnpm-workspace.yaml: added " + workspaceAdded.length + " key(s):");
  for (const line of workspaceAdded) console.log("  " + line);
} else {
  console.log("pnpm-workspace.yaml: already up to date.");
}
if (pkgChanges.length) {
  console.log("\npackage.json: added:");
  for (const c of pkgChanges) console.log("  " + c);
} else {
  console.log("package.json: already up to date.");
}

console.log("\nNext steps:");
console.log("  1. Requires pnpm 11+. Check: pnpm --version");
console.log("  2. Delete node_modules and pnpm-lock.yaml, then reinstall to apply the new pins.");
console.log("  3. If a package needs build scripts (sharp, esbuild, etc.), add it to");
console.log("     onlyBuiltDependencies in pnpm-workspace.yaml.");
console.log("  4. devEngines.packageManager blocks npm/yarn/bun from being used here.");
