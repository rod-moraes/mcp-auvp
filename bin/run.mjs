#!/usr/bin/env node
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 12)) {
  console.error(
    `[mcp-auvp] É preciso Node 22.12 ou mais novo; esta máquina usa ${process.versions.node}. Atualize em https://nodejs.org.`,
  );
  process.exit(1);
}

await import("../dist/index.js");
