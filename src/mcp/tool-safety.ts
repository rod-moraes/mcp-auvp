import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

/**
 * Classificação de risco das tools, usada para:
 *  - anunciar `annotations` (readOnlyHint / destructiveHint) ao cliente MCP,
 *    para que o agente/cliente peça confirmação antes de escrever;
 *  - o modo somente leitura (`--read-only` / `AUVP_READ_ONLY=1`), que esconde
 *    e bloqueia toda tool que altera dados na conta AUVP.
 */
export type ToolRisk = "read" | "write" | "destructive";

/** Apagam, sobrescrevem ou restauram dados existentes. */
const DESTRUCTIVE_PATTERN =
  /^auvp_(financas|carteira)_(delete|update|restore|apply)_/;

/** Criam ou registram dados novos (não apagam nada existente). */
const WRITE_PATTERN = /^auvp_(financas|carteira)_(create|record)_/;

/** Exceções que não seguem o padrão de nome mas gravam no serviço AUVP. */
const EXTRA_WRITE_TOOLS = new Set([
  // POST /users/suggestions: grava o último valor de aporte calculado.
  "auvp_carteira_calculate_contribution",
]);

export function classifyToolRisk(name: string): ToolRisk {
  if (DESTRUCTIVE_PATTERN.test(name)) {
    return "destructive";
  }
  if (WRITE_PATTERN.test(name) || EXTRA_WRITE_TOOLS.has(name)) {
    return "write";
  }
  return "read";
}

export function isWriteTool(name: string): boolean {
  return classifyToolRisk(name) !== "read";
}

export function buildToolAnnotations(name: string): ToolAnnotations {
  const risk = classifyToolRisk(name);
  return {
    readOnlyHint: risk === "read",
    destructiveHint: risk === "destructive",
    openWorldHint: true,
  };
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
