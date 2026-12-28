import { describe, expect, it } from "vitest";
import { ALL_AUVP_MODULES } from "../src/mcp/modules.js";
import { listAuvpTools } from "../src/mcp/registry.js";
import { resolveReadOnly } from "../src/mcp/tool-safety.js";
import { analiticaToolDefinitions } from "../src/analitica/tools.js";
import { carteiraToolDefinitions } from "../src/carteira/tools.js";
import { comunidadeToolDefinitions } from "../src/comunidade/tools.js";
import { dicionarioToolDefinitions } from "../src/dicionario/tools.js";
import { financasToolDefinitions } from "../src/financas/tools.js";
import { minhaToolDefinitions } from "../src/minha/tools.js";
import { fakeApi } from "./helpers/fake-api.js";

const definitions = [
  ...financasToolDefinitions,
  ...analiticaToolDefinitions,
  ...carteiraToolDefinitions,
  ...comunidadeToolDefinitions,
  ...dicionarioToolDefinitions,
  ...minhaToolDefinitions,
];

describe("tools/list", () => {
  it("anuncia nomes únicos, objetos e risco em todas as tools", () => {
    const tools = listAuvpTools();
    expect(new Set(tools.map((tool) => tool.name)).size).toBe(tools.length);
    for (const tool of tools) {
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.annotations?.readOnlyHint).toBeTypeOf("boolean");
      expect(tool).not.toHaveProperty("handler");
    }
  });

  it("não anuncia o login como inofensivo, mas o mantém no modo somente leitura", () => {
    const tool = listAuvpTools(undefined, true).find(({ name }) => name === "auvp_ensure_auth");
    expect(tool?.annotations).toEqual({ readOnlyHint: false, destructiveHint: true });
  });

  it("mantém a lista abaixo de 45 mil caracteres", () => {
    expect(JSON.stringify(listAuvpTools()).length).toBeLessThan(48_000);
  });

  it("filtra por módulo e preserva o login", async () => {
    const names = listAuvpTools(["dicionario"]).map((tool) => tool.name);
    expect(names).toEqual([
      "auvp_ensure_auth",
      "auvp_get_auth_status",
      "auvp_dicionario_search_terms",
      "auvp_dicionario_get_term",
    ]);
    expect(ALL_AUVP_MODULES).toContain("minha");
  });
});

describe("modo somente leitura", () => {
  it("esconde e bloqueia todas as escritas", async () => {
    const api = fakeApi({});
    const writes = definitions.filter((definition) => definition.risk !== "read");
    const visible = new Set(listAuvpTools(undefined, true).map((tool) => tool.name));
    expect(writes.length).toBeGreaterThan(20);
    for (const { name } of writes) {
      expect(visible.has(name)).toBe(false);
      expect((await api.run(name, {}, true)).text).toContain("somente leitura");
    }
    expect(api.calls).toEqual([]);
  });

  it("lê a flag e a variável de ambiente", () => {
    expect(resolveReadOnly(["--read-only"], {})).toBe(true);
    expect(resolveReadOnly([], { AUVP_READ_ONLY: "sim" })).toBe(true);
    expect(resolveReadOnly([], {})).toBe(false);
  });
});

describe("leitura não escreve", () => {
  it("nenhuma tool de leitura envia método de escrita, exceto a consulta em POST da Analítica", async () => {
    const sample = {
      code: "WEGE3", codes: ["WEGE3", "PETR4"], query: "teste", indicator: "roe",
      indicators: ["roe"], metric: "lucro_liquido", fromYear: "2022", toYear: "2026",
      month: "2026-11", from: "2026-01-01", to: "2026-02-01", accountId: 1, transactionId: 1,
      billId: "b1", liveId: "l1", kinds: ["tags"], seal: "blue", segment: "acoes", rankingType: "roe",
      index: "IBOV", report: "region", type: "acoes_nacionais", forum: 8, kind: "solved",
      url: "/topic/1-teste/", termId: "t1", currency: "USD",
    } as Record<string, unknown>;
    for (const tool of definitions.filter((definition) => definition.risk === "read")) {
      const api = fakeApi({});
      const keys = Object.keys(tool.inputSchema.properties ?? {});
      const required = (tool.inputSchema.required ?? []) as string[];
      const wanted = tool.name.endsWith("get_bill_transactions") ? ["billId"] : required;
      const args = Object.fromEntries(
        keys.filter((key) => wanted.includes(key)).map((key) => [key, sample[key]]),
      );
      const result = await api.run(tool.name, args);
      expect(result.text, tool.name).not.toContain("Argumentos inválidos");
      const writes = api.calls.filter(
        (call) => call.method !== "GET" && call.url.pathname !== "/api/bff",
      );
      expect(writes, tool.name).toEqual([]);
    }
  });
});
