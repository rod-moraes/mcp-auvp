import type { Tool } from "@modelcontextprotocol/server";
import { syncAnaliticaCookieFromDisk } from "../analitica/cookies.js";
import { createAuthToolDefinitions } from "../auth/tools.js";
import { syncComunidadeCookieFromDisk } from "../comunidade/cookies.js";
import { comunidadeToolDefinitions } from "../comunidade/tools.js";
import type { AuvpFinancasClient } from "../core/http-client.js";
import { AuvpApiError } from "../core/errors.js";
import { analiticaToolDefinitions } from "../analitica/tools.js";
import { financasToolDefinitions } from "../financas/tools.js";
import { carteiraToolDefinitions } from "../carteira/tools.js";
import { createDashboardToolDefinitions } from "../dashboard/tools.js";
import { dicionarioToolDefinitions } from "../dicionario/tools.js";
import { syncMinhaCookieFromDisk } from "../minha/auth.js";
import { minhaToolDefinitions } from "../minha/tools.js";
import { syncCarteiraTokenFromDisk } from "../carteira/auth.js";
import { syncBearerTokenFromDisk } from "../auth/storage.js";
import { trySilentAuthRefresh } from "../auth/ensure-auth.js";
import {
  errorResult,
  formatToolError,
  type ToolDefinition,
  type ToolResult,
} from "./tool-utils.js";
import {
  ALL_AUVP_MODULES,
  type AuvpModule,
} from "./modules.js";
import { buildToolAnnotations } from "./tool-safety.js";

const toolDefinitionsByModule: Record<AuvpModule, ToolDefinition[]> = {
  financas: financasToolDefinitions,
  analitica: analiticaToolDefinitions,
  comunidade: comunidadeToolDefinitions,
  carteira: carteiraToolDefinitions,
  dicionario: dicionarioToolDefinitions,
  minha: minhaToolDefinitions,
};

function getToolDefinitions(
  enabledModules: readonly AuvpModule[],
  readOnly = false,
): ToolDefinition[] {
  const definitions = [
    ...createAuthToolDefinitions(enabledModules),
    // O painel usa as mesmas tools, sempre em modo somente leitura.
    ...createDashboardToolDefinitions(enabledModules, (client, name, args) =>
      callAuvpTool(client, name, args, enabledModules, true),
    ),
    ...enabledModules.flatMap((moduleName) => toolDefinitionsByModule[moduleName]),
  ];
  return readOnly
    ? definitions.filter((definition) => definition.risk === "read")
    : definitions;
}

const AUTH_TOOLS_WITHOUT_AUTO_REFRESH = new Set([
  "auvp_ensure_auth",
  "auvp_get_auth_status",
]);

export function listAuvpTools(
  enabledModules: readonly AuvpModule[] = ALL_AUVP_MODULES,
  readOnly = false,
): Tool[] {
  return getToolDefinitions(enabledModules, readOnly).map(
    ({ handler: _handler, risk, ...definition }) => ({
      ...definition,
      annotations: definition.annotations ?? buildToolAnnotations(risk),
    }),
  );
}

export async function callAuvpTool(
  client: AuvpFinancasClient,
  name: string,
  args: unknown,
  enabledModules: readonly AuvpModule[] = ALL_AUVP_MODULES,
  readOnly = false,
): Promise<ToolResult> {
  const definition = getToolDefinitions(enabledModules).find((tool) => tool.name === name);

  if (!definition) {
    return errorResult(`Tool desconhecida: ${name}`);
  }
  if (readOnly && definition.risk !== "read") {
    return errorResult(
      `Tool ${name} bloqueada: o MCP está em modo somente leitura (--read-only / AUVP_READ_ONLY).`,
    );
  }
  const { handler } = definition;

  syncBearerTokenFromDisk(client);
  syncAnaliticaCookieFromDisk(client);
  syncComunidadeCookieFromDisk(client);
  syncCarteiraTokenFromDisk(client);
  syncMinhaCookieFromDisk(client);

  try {
    return await handler(client, args ?? {});
  } catch (error) {
    if (!shouldAttemptSilentAuthRefresh(name, error, client)) {
      return errorResult(formatToolError(error, name));
    }
    if (await trySilentAuthRefresh(client, modulesForTool(name, enabledModules))) {
      try {
        return await handler(client, args ?? {});
      } catch (retryError) {
        return errorResult(formatToolError(retryError, name));
      }
    }
    if (name.startsWith("auvp_analitica_") && client.getAuthStatus().hasAnaliticaCookie) {
      // Sem renovação possível: muito da Analítica é público, então tenta sem login.
      try {
        const result = await handler(client.withoutAnaliticaSession(), args ?? {});
        return { ...result, content: [...result.content, ANONYMOUS_NOTICE] };
      } catch {
        // Vale o erro original, que pede login.
      }
    }
    return errorResult(formatToolError(error, name));
  }
}

const ANONYMOUS_NOTICE = {
  type: "text" as const,
  text: "Aviso: a sessão da Analítica venceu e esta consulta foi feita sem login. O selo e parte do histórico podem faltar. Chame auvp_ensure_auth para entrar.",
};

function modulesForTool(
  name: string,
  enabledModules: readonly AuvpModule[],
): readonly AuvpModule[] {
  const moduleName = enabledModules.find((candidate) =>
    name.startsWith(`auvp_${candidate}_`),
  );
  return moduleName ? [moduleName] : enabledModules;
}

function shouldAttemptSilentAuthRefresh(
  name: string,
  error: unknown,
  client: AuvpFinancasClient,
): boolean {
  return (
    // Com chave de API recusada, renovar a sessão do navegador não resolve.
    !(name.startsWith("auvp_financas_") && client.hasFinancasApiKey()) &&
    !AUTH_TOOLS_WITHOUT_AUTO_REFRESH.has(name) &&
    error instanceof AuvpApiError &&
    error.status === 401
  );
}
