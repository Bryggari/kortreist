// Metro-konfig for pnpm-monorepo (WEB-T01).
// Expo SDK 51 auto-detekterer ikke monorepo — watchFolders og nodeModulesPaths settes manuelt.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Se endringer i packages/core uten restart, og resolv pakker fra rot-node_modules.
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
	path.resolve(projectRoot, "node_modules"),
	path.resolve(workspaceRoot, "node_modules"),
];

module.exports = config;
