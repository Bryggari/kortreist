#!/usr/bin/env node
// verify-m3-profil.js — alias for verify-M3-T06 (Tabs + Min side + medlemskort)
require("node:child_process").execSync(
	`node ${require("node:path").join(__dirname, "verify-M3-T06.js")}`,
	{ stdio: "inherit" },
);
