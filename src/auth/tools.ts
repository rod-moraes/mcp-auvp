import { z } from "zod";
import { loadPersistedCarteiraToken } from "../carteira/auth.js";
import { getMcpProjectInfo } from "../core/project.js";
import { ALL_AUVP_MODULES, type AuvpModule } from "../mcp/modules.js";
import { defineTool, type ToolDefinition } from "../mcp/tool-utils.js";
import { ensureAuth } from "./ensure-auth.js";
import { decodeJwtPayload, loadPersistedBearerToken } from "./storage.js";

const ensureAuthSchema = z
  .object({
    interactive: z
      .boolean()
      .default(true)
      .describe("false: nunca abre janela, só tenta renovar em segundo plano"),
    forceBrowser: z.boolean().default(false).describe("Renova mesmo com a sessão válida"),
    fresh: z
      .boolean()
      .default(false)
      .describe("Apaga o login salvo e começa do zero, para trocar de conta"),
  })
  .strict();

export function createAuthToolDefinitions(
  enabledModules: readonly AuvpModule[] = ALL_AUVP_MODULES,
): ToolDefinition[] {
  return [
    // Fica disponível em --read-only, mas não é inofensiva: `fresh` apaga o login.
    { ...defineTool(
      "auvp_ensure_auth",
      "Garante o login na AUVP: reaproveita a sessão salva, renova em segundo plano e só abre o navegador se for preciso.",
      ensureAuthSchema,
      async (client, args) => ensureAuth(client, { ...args, modules: enabledModules }),
    ), annotations: { readOnlyHint: false, destructiveHint: true } },
    defineTool(
      "auvp_get_auth_status",
      "Mostra quais sessões estão salvas e quando vencem, sem revelar credenciais.",
      z.object({}).strict(),
      async (client) => ({
        ...client.getAuthStatus(),
        expiresAt: {
          financas: expiry(loadPersistedBearerToken()),
          carteira: expiry(loadPersistedCarteiraToken()),
        },
        project: getMcpProjectInfo(),
      }),
    ),
  ];
}

function expiry(token: string | undefined): string | null {
  const exp = token ? decodeJwtPayload(token)?.exp : undefined;
  return typeof exp === "number" ? new Date(exp * 1_000).toISOString() : null;
}
