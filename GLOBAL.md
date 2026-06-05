# Global defaults for your entire machine

The folders in this repo set the supply-chain defaults per project. This file shows how to apply the same defaults globally, so any new project you start on this machine inherits them without having to copy anything.

Per-project settings still win wherever they exist. Global settings are the fallback.

There is no fix script for this. Global config sits outside any project and touches your user account, so a copy-paste-and-verify flow is safer than a one-shot script someone clones off the internet. Each section below tells you the exact path for your OS, the exact snippet to drop in, and the command to verify it.

## Heads up: corepack

`packageManager` and `devEngines.packageManager` are only enforced if corepack is enabled. Node 20+ ships corepack, but it is disabled by default. Enable it once per machine:

```
corepack enable
```

After that, pnpm and yarn projects with a `packageManager` field will use the pinned version automatically, and `devEngines.packageManager` will be respected on install.

Bun does not participate in corepack and does not yet honor `devEngines.packageManager` (tracked at [oven-sh/bun#26512](https://github.com/oven-sh/bun/issues/26512)). The bun example in this repo uses a vendored `preinstall.mjs` instead.

## npm

The global file is `~/.npmrc` on every OS. npm 11+ on Windows reads it from `%USERPROFILE%\.npmrc`, which is the same path.

| OS | Path |
| --- | --- |
| macOS, Linux | `~/.npmrc` |
| Windows | `%USERPROFILE%\.npmrc` (typically `C:\Users\<you>\.npmrc`) |

Add these lines:

```
save-exact=true
save-prefix=
min-release-age=7
ignore-scripts=true
audit-level=moderate
fund=false
```

Do not add `engine-strict=true` globally. It would make every project with an `engines` field hard-fail on a version mismatch, even projects you have not opted in. Set that one per project.

Verify:

```
npm config get min-release-age
npm config get save-exact
npm config get ignore-scripts
```

You can also point npm at the file directly: `npm config edit --global` opens it.

## pnpm

pnpm uses a YAML config file under XDG-style paths. It is separate from the `rc` file (which is for auth and registry only).

| OS | Path |
| --- | --- |
| macOS | `~/Library/Preferences/pnpm/config.yaml` |
| Linux | `~/.config/pnpm/config.yaml` (or `$XDG_CONFIG_HOME/pnpm/config.yaml`) |
| Windows | `%LOCALAPPDATA%\pnpm\config\config.yaml` (typically `C:\Users\<you>\AppData\Local\pnpm\config\config.yaml`) |

Confirm the path on your machine:

```
pnpm config get globalconfig
```

Add to `config.yaml`:

```yaml
minimumReleaseAge: 10080
blockExoticSubdeps: true
trustPolicy: no-downgrade
```

Notes:

- `minimumReleaseAge` is in minutes. `10080` is 7 days. pnpm 11 already defaults to 1440 (1 day) for new installs; this tightens it.
- Do not set `onlyBuiltDependencies` globally. It is an allowlist that only makes sense in the context of a specific project's dependency tree.
- Do not set `packageManager` or `devEngines.packageManager` globally. Those live in each project's `package.json`.

The save-exact behaviour for pnpm is controlled via `.npmrc` (not `config.yaml`). For a global pin, add to `~/.npmrc`:

```
save-exact=true
save-prefix=
ignore-scripts=true
```

Verify:

```
pnpm config get minimumReleaseAge
pnpm config get trustPolicy
```

## bun

Bun reads a global TOML file from your home directory. There is an open issue where global bun config is sometimes not loaded for `bun install` ([oven-sh/bun#26408](https://github.com/oven-sh/bun/issues/26408)), so do not treat the global file as your only line of defense. Keep per-project `bunfig.toml` for anything you care about.

| OS | Path |
| --- | --- |
| macOS, Linux | `~/.bunfig.toml` (also `$XDG_CONFIG_HOME/.bunfig.toml` if `$XDG_CONFIG_HOME` is set) |
| Windows | `%USERPROFILE%\.bunfig.toml` |

Add:

```toml
[install]
exact = true
minimumReleaseAge = 604800
```

Notes:

- `minimumReleaseAge` is in seconds. `604800` is 7 days. Bun's own default is 3 days (`259200`); this tightens it.
- Do not set `frozenLockfile = true` globally. It will break the first install on any new project.
- `trustedDependencies` belongs in each project's `package.json`, not the global bunfig.

Verify by starting `bun add` on a package newer than 7 days; bun should refuse.

## yarn (berry, v4)

Yarn berry loads a per-user file from your home directory. Corepack must be enabled for `packageManager` to work, but the rc file is read independently.

| OS | Path |
| --- | --- |
| macOS, Linux | `~/.yarnrc.yml` |
| Windows | `%USERPROFILE%\.yarnrc.yml` |

Add:

```yaml
enableScripts: false
enableHardenedMode: true
npmMinimalAgeGate: "7d"
checksumBehavior: throw
defaultSemverRangePrefix: ""
enableStrictSsl: true
```

Notes:

- Do not add `nodeLinker: node-modules` globally if you ever want a project to use PnP. It is fine to leave the global file silent on this and pick per project.
- `npmPreapprovedPackages` is per project. Adding global preapprovals defeats the age gate.
- Yarn classic (v1) does not read this file; the format is berry-only.

Verify:

```
yarn config get enableHardenedMode
yarn config get npmMinimalAgeGate
yarn config get enableScripts
```

## What stays per-project

These settings only make sense inside a specific project, do not put them in your global config:

- `engines.*` and `engine-strict` (npm), `engines` (other managers).
- `packageManager` in `package.json`.
- `devEngines.packageManager` in `package.json`.
- `onlyBuiltDependencies` (pnpm) and `trustedDependencies` (bun) and `dependenciesMeta.<pkg>.built` (yarn). These are per-project allowlists.
- `npmPreapprovedPackages` (yarn). Same reason.
- `frozenLockfile` (bun, in CI only).
- `preinstall` scripts.

## A note on system-wide config

Each manager also supports a system-wide config at paths like `/etc/npmrc` or `/usr/local/etc/...`. Skip these on a personal machine. They affect every user on the system, and the per-user files above already cover the use case. On a shared dev box or CI runner image where you want hardening for every user, system-wide config is the right place, but pick paths from each manager's own docs since they vary by install method (Homebrew, asdf, mise, system package, etc.).
