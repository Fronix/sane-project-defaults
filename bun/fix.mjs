#!/usr/bin/env node
// Retrofit bun supply-chain hardening onto an existing project.
// Run from the root of the target project: `node path/to/this/fix.mjs`.
// Idempotent: only adds missing keys, never overwrites user values.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const cwd = process.cwd();
const pkgPath = join(cwd, "package.json");
const bunfigPath = join(cwd, "bunfig.toml");

if (!existsSync(pkgPath)) {
  console.error("No package.json in current directory. Run this from your project root.");
  process.exit(1);
}

const INSTALL_DEFAULTS = {
  exact: "true",
  frozenLockfile: "false",
  minimumReleaseAge: "604800",
  minimumReleaseAgeExcludes: "[]",
};

// Minimal TOML parser: only inspects top-level keys inside the [install]
// table. Sufficient to avoid clobbering user values. We never rewrite
// keys, only append missing ones inside [install].
function readInstallKeys(text) {
  const keys = new Set();
  let inInstall = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[")) {
      inInstall = line === "[install]";
      continue;
    }
    if (!inInstall) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    keys.add(line.slice(0, eq).trim());
  }
  return keys;
}

let bunfigText = existsSync(bunfigPath) ? readFileSync(bunfigPath, "utf8") : "";
const existingKeys = readInstallKeys(bunfigText);

const bunfigAdded = [];
const toAppend = [];
for (const [k, v] of Object.entries(INSTALL_DEFAULTS)) {
  if (!existingKeys.has(k)) {
    toAppend.push(`${k} = ${v}`);
    bunfigAdded.push(`${k} = ${v}`);
  }
}

if (toAppend.length) {
  if (!bunfigText.includes("[install]")) {
    if (bunfigText && !bunfigText.endsWith("\n")) bunfigText += "\n";
    bunfigText += (bunfigText ? "\n" : "") + "[install]\n";
  } else if (!bunfigText.endsWith("\n")) {
    bunfigText += "\n";
  }
  bunfigText += toAppend.join("\n") + "\n";
  writeFileSync(bunfigPath, bunfigText);
} else if (!existsSync(bunfigPath)) {
  writeFileSync(bunfigPath, "");
}

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const pkgChanges = [];

pkg.engines ??= {};
if (!pkg.engines.node) {
  pkg.engines.node = ">=20";
  pkgChanges.push('engines.node = ">=20"');
}
if (!pkg.engines.bun) {
  pkg.engines.bun = ">=1.3";
  pkgChanges.push('engines.bun = ">=1.3"');
}

if (!Array.isArray(pkg.trustedDependencies)) {
  pkg.trustedDependencies = [];
  pkgChanges.push("trustedDependencies = []");
}

pkg.scripts ??= {};
if (!pkg.scripts.preinstall) {
  pkg.scripts.preinstall = "node ./preinstall.mjs";
  pkgChanges.push('scripts.preinstall = "node ./preinstall.mjs"');
}

writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

// Vendor the preinstall guard so the project does not have to fetch
// anything from the network at install time. bun does not yet honor
// devEngines.packageManager (oven-sh/bun#26512), so we use a tiny
// inline check on the user agent.
const preinstallPath = join(cwd, "preinstall.mjs");
let wrotePreinstall = false;
if (!existsSync(preinstallPath)) {
  writeFileSync(
    preinstallPath,
    `#!/usr/bin/env node
// Block installs from any manager other than bun.
// bun does not yet honor devEngines.packageManager (oven-sh/bun#26512),
// so we read the user agent that the running manager sets and bail out.
// No network, no external dependencies, no npx.

const ua = process.env.npm_config_user_agent || "";
const expected = "bun";

if (!ua.startsWith(expected + "/")) {
  const detected = ua.split(" ")[0] || "unknown";
  console.error(\`This project requires \${expected}. Detected: \${detected}\`);
  console.error(\`Install with: \${expected} install\`);
  process.exit(1);
}
`
  );
  wrotePreinstall = true;
}

console.log("bun hardening applied.\n");
if (bunfigAdded.length) {
  console.log("bunfig.toml: added " + bunfigAdded.length + " key(s) under [install]:");
  for (const line of bunfigAdded) console.log("  " + line);
} else {
  console.log("bunfig.toml: already up to date.");
}
if (pkgChanges.length) {
  console.log("\npackage.json: added:");
  for (const c of pkgChanges) console.log("  " + c);
} else {
  console.log("package.json: already up to date.");
}
if (wrotePreinstall) {
  console.log("\npreinstall.mjs: written (vendored guard, no network calls).");
} else {
  console.log("\npreinstall.mjs: already present, left untouched.");
}

console.log("\nNext steps:");
console.log("  1. Requires bun 1.3+ for minimumReleaseAge. Check: bun --version");
console.log("  2. Delete node_modules and bun.lock, then reinstall to apply the new pins.");
console.log("  3. If a package needs lifecycle scripts (sharp, esbuild, etc.), add it to");
console.log("     trustedDependencies in package.json.");
console.log("  4. In CI, set frozenLockfile = true to fail on lockfile drift.");
console.log("  5. preinstall.mjs blocks npm/pnpm/yarn from being used here.");
