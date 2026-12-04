import { describe, expect, it, vi } from "vitest";
import { financasToolDefinitions } from "../src/financas/tools.js";
import { carteiraToolDefinitions } from "../src/carteira/tools.js";
import { analiticaToolDefinitions } from "../src/analitica/tools.js";
import { comunidadeToolDefinitions } from "../src/comunidade/tools.js";
import { dicionarioToolDefinitions } from "../src/dicionario/tools.js";
import { callAuvpTool, listAuvpTools } from "../src/mcp/registry.js";
import {
  buildToolAnnotations,
  classifyToolRisk,
  isWriteTool,
  resolveReadOnly,
} from "../src/mcp/tool-safety.js";
import type { AuvpFinancasClient } from "../src/core/http-client.js";

const ALL_DEFINITIONS = [
  ...financasToolDefinitions,
  ...carteiraToolDefinitions,
  ...analiticaToolDefinitions,
  ...comunidadeToolDefinitions,
  ...dicionarioToolDefinitions,
];

// POST/PATCH/DELETE contra Finanças e Carteira alteram dados da conta.
// (postAnalitica é usado só para consultas, por isso não entra aqui.)
const WRITE_CALL = /client\.(post|patch|put|delete|postCarteira|patchCarteira|deleteCarteira)\(/;

describe("tool safety classification", () => {
  it("classifies every tool that calls a write method as write/destructive", () => {
    const unclassified = ALL_DEFINITIONS.filter(
      (definition) =>
        WRITE_CALL.test(definition.handler.toString()) &&
        !isWriteTool(definition.name),
    ).map((definition) => definition.name);

    expect(unclassified).toEqual([]);
  });

  it("marks deletes and updates as destructive", () => {
    expect(classifyToolRisk("auvp_financas_delete_account")).toBe("destructive");
    expect(classifyToolRisk("auvp_carteira_update_asset")).toBe("destructive");
    expect(classifyToolRisk("auvp_financas_create_tag")).toBe("write");
    expect(classifyToolRisk("auvp_analitica_get_home_ranking")).toBe("read");
    expect(buildToolAnnotations("auvp_comunidade_search")).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
  });

  it("exposes annotations on tools/list", () => {
    const tools = listAuvpTools();
    expect(tools.every((tool) => tool.annotations?.readOnlyHint !== undefined)).toBe(true);
    const del = tools.find((tool) => tool.name === "auvp_financas_delete_account");
    expect(del?.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });
});

describe("read-only mode", () => {
  it("is enabled by flag or env", () => {
    expect(resolveReadOnly(["--read-only"], {})).toBe(true);
    expect(resolveReadOnly([], { AUVP_READ_ONLY: "1" })).toBe(true);
    expect(resolveReadOnly([], { AUVP_READ_ONLY: "true" })).toBe(true);
    expect(resolveReadOnly([], {})).toBe(false);
    expect(resolveReadOnly([], { AUVP_READ_ONLY: "0" })).toBe(false);
  });

  it("hides write tools from tools/list", () => {
    const names = listAuvpTools(undefined, true).map((tool) => tool.name);
    expect(names.some(isWriteTool)).toBe(false);
    expect(names).toContain("auvp_financas_list_accounts");
    expect(names).toContain("auvp_ensure_auth");
  });

  it("refuses to run write tools even if called directly", async () => {
    const client = { delete: vi.fn() } as unknown as AuvpFinancasClient;
    const result = await callAuvpTool(
      client,
      "auvp_financas_delete_account",
      { accountId: "x" },
      undefined,
      true,
    );
    expect(result.isError).toBe(true);
    expect(client.delete).not.toHaveBeenCalled();
  });
});
