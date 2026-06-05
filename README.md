# sane-project-defaults

Copy-pasteable supply-chain hardening defaults for JS/TS projects, one example per package manager: npm, pnpm, bun, yarn.

## Why

Through 2025 and 2026 the npm ecosystem was hit by a string of supply-chain attacks: the September 2025 debug/chalk hijack, the Shai-Hulud worm, Glassworm, and the March 2026 Axios compromise. In every case, projects that installed with default settings were exposed to malicious code within minutes of publication, often via automatic execution of lifecycle scripts at install time.

Every modern package manager now ships settings that close most of these holes. They are off by default in npm, partially on by default in bun and yarn, and on by default in pnpm 11. This repo gives you one folder per package manager containing:

1. The config files with the recommended hardening already set.
2. A `fix.mjs` script that retrofits the same hardening onto an existing project, non-destructively.

What you get, in plain terms:

- New versions of dependencies are not installed for the first 7 days after publication, so attacks that get detected and pulled within hours never reach your machine.
- Lifecycle scripts (`postinstall` and friends) from dependencies do not run unless you have explicitly allow-listed the package.
- Versions are pinned exactly. A caret range will not silently pull in a poisoned patch release.
- A native `devEngines.packageManager` check (or a vendored `preinstall.mjs` for bun) prevents the wrong package manager from being used by mistake. No `npx` shell-out, no network call at install time.
- For yarn, the lockfile is validated against the registry on every install, blocking lockfile-poisoning PRs.

## Quick start

Pick the folder for your package manager. Either:

- Copy the contents of that folder into a new project, or
- From inside an existing project, run the `fix.mjs` for your manager:

```
node path/to/sane-project-defaults/npm/fix.mjs
node path/to/sane-project-defaults/pnpm/fix.mjs
node path/to/sane-project-defaults/bun/fix.mjs
node path/to/sane-project-defaults/yarn/fix.mjs
```

The fix script writes the manager's config file and merges a few keys into `package.json`. It only adds missing keys, never overwrites values you have already set. Running it twice is a no-op.

After running, delete `node_modules` and the lockfile, then reinstall so the new pins take effect.

## Machine-wide defaults

To apply these defaults globally so every new project on the machine inherits them, see [GLOBAL.md](GLOBAL.md). It covers exact config paths for npm, pnpm, bun, and yarn on macOS, Windows, and Linux, plus the corepack setup that makes `packageManager` enforcement actually work.

## Version requirements

| Manager | Minimum version | Why |
| --- | --- | --- |
| npm | 11.10.0 | `min-release-age` was added in 11.10. |
| pnpm | 11.0.0 | `minimumReleaseAge`, `trustPolicy`, `blockExoticSubdeps` are pnpm 11 features. |
| bun | 1.3.0 | `minimumReleaseAge` was added in 1.3. |
| yarn | 4.14.0 | `enableScripts` flipped to off-by-default in 4.14. Hardened mode and age gate predate it. |

## npm

Files: [`npm/.npmrc`](npm/.npmrc), [`npm/package.json`](npm/package.json), [`npm/fix.mjs`](npm/fix.mjs).

### .npmrc

| Key | Value | What it does |
| --- | --- | --- |
| `save-exact` | `true` | `npm install <pkg>` records the exact version, not a caret range. |
| `save-prefix` | empty | Belt-and-braces for the above. No prefix is added even if something passes `--save`. |
| `min-release-age` | `7` | npm refuses to resolve any version less than 7 days old. This is the headline supply-chain defense. Unit is days. |
| `ignore-scripts` | `true` | No dependency lifecycle scripts run on install. This is the only granular control npm offers. There is no per-package allowlist. |
| `engine-strict` | `true` | `engines` in `package.json` becomes a hard requirement, not a warning. |
| `audit-level` | `moderate` | `npm install` exits non-zero on any moderate-or-higher vulnerability. Useful in CI. |
| `fund` | `false` | Quiets the post-install funding banner. Cosmetic. |
| `package-lock` | `true` | Keep the lockfile generation on. |

### package.json additions

- `engines.node = ">=20"`, `engines.npm = ">=11.10.0"`.
- `devEngines.packageManager = { name: "npm", version: ">=11.10.0", onFail: "error" }`. npm 11+ enforces this natively. If anyone runs `pnpm`, `yarn`, or `bun` in this project, the install aborts. No `npx`, no network call at install time.

### Allowlisting build scripts

npm has no per-package allowlist for install scripts. If you need a package's postinstall to run (for example `sharp`, `esbuild`), install with scripts disabled and then explicitly rebuild it:

```
npm install
npm rebuild sharp
```

Or temporarily run `npm install --ignore-scripts=false sharp` and pin the version.

## pnpm

Files: [`pnpm/pnpm-workspace.yaml`](pnpm/pnpm-workspace.yaml), [`pnpm/.npmrc`](pnpm/.npmrc), [`pnpm/package.json`](pnpm/package.json), [`pnpm/fix.mjs`](pnpm/fix.mjs).

### pnpm-workspace.yaml

| Key | Value | What it does |
| --- | --- | --- |
| `minimumReleaseAge` | `10080` | Minutes. 7 days. pnpm 11 defaults this to 1440 (1 day); this example tightens it. |
| `blockExoticSubdeps` | `true` | A transitive dependency cannot pull in a git URL, tarball URL, or other non-registry source. Closes a backdoor commonly used in malicious packages. |
| `trustPolicy` | `no-downgrade` | If a package previously had stronger publisher trust signals (provenance, trusted publisher) and now has weaker ones, installation is blocked. Counters account-takeover republishes. |
| `onlyBuiltDependencies` | `[]` | Explicit allowlist for packages permitted to run build scripts. Empty by default, add packages as you genuinely need them. |

### .npmrc (pnpm reads both files)

| Key | Value | What it does |
| --- | --- | --- |
| `save-exact` | `true` | Pins the exact version on install. |
| `save-prefix` | empty | Belt-and-braces. |
| `ignore-scripts` | `true` | Belt-and-braces with pnpm 11's default script blocking. Stops dependency lifecycle scripts dead even if someone later flips `dangerouslyAllowAllBuilds`. |
| `auto-install-peers` | `true` | Peers get installed automatically. Convenience, not security. |
| `strict-peer-dependencies` | `true` | Mismatched peer versions become hard errors, not warnings. Surfaces dependency-tree confusion early. |

### package.json additions

- `engines.node = ">=20"`, `engines.pnpm = ">=11"`.
- `packageManager = "pnpm@11.0.0"` so corepack pins the right manager.
- `devEngines.packageManager = { name: "pnpm", version: ">=11", onFail: "error" }`. pnpm enforces this natively, see [pnpm docs](https://pnpm.io/package_json#devenginespackagemanager). Trying to install with npm/yarn/bun in this project fails immediately.

### Allowlisting build scripts

Add the package name to `onlyBuiltDependencies` in `pnpm-workspace.yaml`:

```yaml
onlyBuiltDependencies:
  - sharp
  - esbuild
```

## bun

Files: [`bun/bunfig.toml`](bun/bunfig.toml), [`bun/package.json`](bun/package.json), [`bun/preinstall.mjs`](bun/preinstall.mjs), [`bun/fix.mjs`](bun/fix.mjs).

### bunfig.toml `[install]`

| Key | Value | What it does |
| --- | --- | --- |
| `exact` | `true` | `bun add <pkg>` records the exact version. |
| `frozenLockfile` | `false` | Local default. Set this to `true` in CI so installs fail on lockfile drift. |
| `minimumReleaseAge` | `604800` | Seconds. 7 days. Bun's default is 3 days (`259200`); this example tightens it. |
| `minimumReleaseAgeExcludes` | `[]` | Allowlist of packages exempt from the age gate. Add things like `"@types/node"` or `"typescript"` here if the wait becomes painful for them. |

### package.json additions

- `engines.node = ">=20"`, `engines.bun = ">=1.3"`.
- `trustedDependencies = []`. Bun does not run dependency lifecycle scripts by default. To allow one, add its name to this array.
- `scripts.preinstall = "node ./preinstall.mjs"`. Bun does not yet honor `devEngines.packageManager` (tracked in [oven-sh/bun#26512](https://github.com/oven-sh/bun/issues/26512)), so this folder ships a tiny vendored `preinstall.mjs` that reads `npm_config_user_agent` and aborts if the manager is not bun. No `npx`, no network call. Swap to `devEngines` once bun supports it.

### Allowlisting build scripts

Add the package name to `trustedDependencies` in `package.json`:

```json
"trustedDependencies": ["sharp", "esbuild"]
```

## yarn (berry, v4)

Files: [`yarn/.yarnrc.yml`](yarn/.yarnrc.yml), [`yarn/package.json`](yarn/package.json), [`yarn/fix.mjs`](yarn/fix.mjs).

### .yarnrc.yml

| Key | Value | What it does |
| --- | --- | --- |
| `nodeLinker` | `node-modules` | Use the classic `node_modules` layout. Drop this line if you want PnP. |
| `enableScripts` | `false` | Block all dependency lifecycle scripts. Yarn 4.14 made this the default, but it does not hurt to set it explicitly. |
| `enableHardenedMode` | `true` | On every install, yarn re-fetches each resolution and validates it against the registry. Blocks lockfile-poisoning PRs. Default is on only inside public-repo PRs; this turns it on everywhere. |
| `npmMinimalAgeGate` | `"7d"` | Refuses to install package versions younger than 7 days. |
| `npmPreapprovedPackages` | `[]` | Allowlist of packages exempt from the age gate. |
| `checksumBehavior` | `throw` | Any checksum mismatch is a hard error. |
| `defaultSemverRangePrefix` | empty string | `yarn add <pkg>` records the exact version instead of `^x.y.z`. Yarn's equivalent of `save-exact`. |
| `enableStrictSsl` | `true` | Reject invalid TLS certificates when fetching packages. |

### package.json additions

- `engines.node = ">=20"`, `engines.yarn = ">=4.14"`.
- `packageManager = "yarn@4.5.0"` so corepack pins the right manager.
- `devEngines.packageManager = { name: "yarn", version: ">=4.14", onFail: "error" }`. Enforced by corepack at install time. If a developer tries to run `npm/pnpm/bun` here, corepack aborts.

### Allowlisting build scripts

Yarn does this per package via `dependenciesMeta` in `package.json`:

```json
"dependenciesMeta": {
  "sharp": { "built": true },
  "esbuild": { "built": true }
}
```

To allowlist a package below the age gate, add its name to `npmPreapprovedPackages` in `.yarnrc.yml`.

## What this does NOT protect against

- **Typosquatting.** None of these settings stop you from installing `colorss` instead of `colors`. Use a registry proxy or a service like socket.dev for that.
- **Malicious versions older than the cooldown.** If a package was compromised more than 7 days ago and is still on the registry, the age gate will not help. Audit and dependency review still matter.
- **Malicious code that runs at app runtime.** These settings prevent install-time code execution. A package that only runs malware when your app imports it will not be caught here. Code review and behavioral analysis tools are the answer for that.
- **Compromised CI/CD credentials.** If an attacker has your npm token, they can publish from your account regardless of these client-side settings. Use trusted publishing and short-lived tokens.

## License

MIT
