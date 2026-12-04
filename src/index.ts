#!/usr/bin/env node
import { runStdioServer } from "./server.js";
import { resolveEnabledModules } from "./mcp/modules.js";
import { resolveReadOnly } from "./mcp/tool-safety.js";

async function main(): Promise<void> {
  const enabledModules = resolveEnabledModules();
  const readOnly = resolveReadOnly();
  if (readOnly) {
    console.error("[mcp-auvp] Modo somente leitura: tools de escrita desativadas.");
  }
  await runStdioServer({ enabledModules, readOnly });
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`mcp-auvp failed to start: ${message}`);
  process.exit(1);
});
