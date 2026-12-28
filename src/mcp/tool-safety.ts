import type { ToolAnnotations } from "@modelcontextprotocol/server";
import type { ToolRisk } from "./tool-utils.js";

/**
 * Risco das tools, usado para:
 *  - anunciar `annotations` (readOnlyHint / destructiveHint) ao cliente MCP,
 *    para que ele peça confirmação antes de escrever;
 *  - o modo somente leitura (`--read-only` / `AUVP_READ_ONLY=1`), que esconde
 *    e bloqueia toda tool que altera dados na conta AUVP.
 */
export function buildToolAnnotations(risk: ToolRisk): ToolAnnotations {
  return risk === "read"
    ? { readOnlyHint: true }
    : { readOnlyHint: false, destructiveHint: risk === "destructive" };
}

const TRUE_VALUES = new Set(["1", "true", "yes", "sim", "on"]);

export function resolveReadOnly(
  args: readonly string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (args.includes("--read-only")) {
    return true;
  }
  const value = env.AUVP_READ_ONLY?.trim().toLowerCase();
  return value ? TRUE_VALUES.has(value) : false;
}
