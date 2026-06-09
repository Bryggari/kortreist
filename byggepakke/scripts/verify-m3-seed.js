#!/usr/bin/env node
// verify-m3-seed.js — alias for verify-M3-T02.
require("node:child_process").execSync(
	`node ${require("node:path").join(__dirname, "verify-M3-T02.js")}`,
	{ stdio: "inherit" },
);
