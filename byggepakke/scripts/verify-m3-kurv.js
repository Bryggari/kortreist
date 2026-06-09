#!/usr/bin/env node
// verify-m3-kurv.js — alias for verify-M3-T04.
require("node:child_process").execSync(
	`node ${require("node:path").join(__dirname, "verify-M3-T04.js")}`,
	{ stdio: "inherit" },
);
