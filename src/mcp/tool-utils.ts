import type { CallToolResult, Tool } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { AuvpFinancasClient } from "../core/http-client.js";
import { AuvpApiError, AuvpConfigError, isBlockedBySite } from "../core/errors.js";
import { serializePayload } from "./payload.js";

export type ToolResult = CallToolResult;

/**
 * Risco da tool, anunciado ao cliente em `annotations` e usado pelo modo
 * somente leitura: `write` cria dados; `destructive` altera ou apaga.
 */
export type ToolRisk = "read" | "write" | "destructive";

export type ToolHandler = (
  client: AuvpFinancasClient,
  args: unknown,
) => Promise<ToolResult>;

export interface ToolDefinition extends Tool {
  risk: ToolRisk;
  handler: ToolHandler;
}

/**
 * O schema zod é a única fonte: valida os argumentos e gera o JSON Schema
 * publicado em `tools/list`. O valor devolvido pelo handler vira JSON compacto.
 */
export function defineTool<Schema extends z.ZodType>(
  name: string,
  description: string,
  schema: Schema,
  handler: (client: AuvpFinancasClient, args: z.output<Schema>) => Promise<unknown>,
  risk: ToolRisk = "read",
): ToolDefinition {
  return {
    name,
    description,
    inputSchema: toInputSchema(schema),
    risk,
    handler: async (client, args) =>
      jsonResult(await handler(client, schema.parse(args ?? {}))),
  };
}

function toInputSchema(schema: z.ZodType): Tool["inputSchema"] {
  const { $schema: _schema, ...jsonSchema } = z.toJSONSchema(schema, {
    io: "input",
  });
  return pruneSchema(jsonSchema) as Tool["inputSchema"];
}

/**
 * Enxuga o que o zod gera: limites implícitos, o tipo repetido em enums e a
 * alternativa em texto dos ids, que o servidor aceita mas não precisa anunciar.
 */
function pruneSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(pruneSchema);
  if (!value || typeof value !== "object") return value;
  const schema = value as Record<string, unknown>;

  if (Array.isArray(schema.anyOf)) {
    const options = schema.anyOf as Array<Record<string, unknown>>;
    const integer = options.find((option) => option.type === "integer");
    const digits = options.find((option) => option.pattern === "^\\d+$");
    if (integer && digits && options.length === 2) {
      const { anyOf: _anyOf, ...rest } = schema;
      return { type: "integer", ...rest };
    }
  }

  return Object.fromEntries(
    Object.entries(schema)
      .filter(
        ([key, entry]) =>
          !(
            (key === "maximum" && entry === Number.MAX_SAFE_INTEGER) ||
            (key === "minimum" && entry === Number.MIN_SAFE_INTEGER) ||
            (key === "minLength" && entry === 1) ||
            // O servidor recusa campos extras de qualquer forma.
            (key === "additionalProperties" && entry === false)
          ),
      )
      .map(([key, entry]) => [key, pruneSchema(entry)]),
  );
}

export function jsonResult(value: unknown): ToolResult {
  return { content: [{ type: "text", text: serializePayload(value) }] };
}

export function errorResult(message: string): ToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
  };
}

export function formatToolError(error: unknown, toolName?: string): string {
  if (error instanceof z.ZodError) {
    return `Argumentos inválidos: ${error.issues
      .map((issue) => `${issue.path.join(".") || "<root>"}: ${issue.message}`)
      .join("; ")}`;
  }

  if (error instanceof AuvpApiError && error.status === 401) {
    const hint = toolName
      ? ` Chame a ferramenta auvp_ensure_auth para renovar a sessão.`
      : "";
    return `${error.message}${hint}`;
  }

  if (error instanceof AuvpApiError) {
    return formatAuvpApiError(error);
  }

  if (error instanceof AuvpConfigError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Erro desconhecido ao executar a tool da AUVP.";
}

function formatAuvpApiError(error: AuvpApiError): string {
  const parts = [error.message];
  const validationHint = formatApiValidationBody(error.responseBody);

  if (validationHint) {
    parts.push(validationHint);
  }

  if (isBlockedBySite(error)) {
    return "O site da AUVP bloqueou temporariamente os acessos desta rede, em geral por excesso de consultas. Pare de consultar, avise o usuário e espere alguns minutos.";
  }
  if (error.status === 403) {
    parts.push("O plano ou a permissão atual não alcança esta consulta.");
  }

  return parts.join(" ");
}

function formatApiValidationBody(responseBody?: string): string | undefined {
  if (!responseBody?.trim()) {
    return undefined;
  }

  try {
    const payload = JSON.parse(responseBody) as {
      message?: unknown;
      error?: unknown;
    };

    if (Array.isArray(payload.message)) {
      return `Validação da API: ${payload.message.join("; ")}.`;
    }

    if (typeof payload.message === "string" && payload.error === "Bad Request") {
      return `Validação da API: ${payload.message}.`;
    }
  } catch {
    return undefined;
  }

  return undefined;
}
