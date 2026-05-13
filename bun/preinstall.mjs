#!/usr/bin/env node
// Block installs from any manager other than bun.
// bun does not yet honor devEngines.packageManager (oven-sh/bun#26512),
// so we read the user agent that the running manager sets and bail out.
// No network, no external dependencies, no npx.

const ua = process.env.npm_config_user_agent || "";
const expected = "bun";

if (!ua.startsWith(expected + "/")) {
  const detected = ua.split(" ")[0] || "unknown";
  console.error(`This project requires ${expected}. Detected: ${detected}`);
  console.error(`Install with: ${expected} install`);
  process.exit(1);
}
