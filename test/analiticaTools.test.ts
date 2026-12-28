import { describe, expect, it, vi } from "vitest";
import { formatAnaliticaRankingResponse } from "../src/analitica/ranking-display.js";
import { callAuvpTool } from "../src/mcp/registry.js";
import { fakeApi } from "./helpers/fake-api.js";

const LOGIN_PAGE = "<html><head><title>Login AUVP</title></head></html>";

describe("Analítica: sessão", () => {
  it("sem renovação possível, consulta sem o cookie vencido e avisa", async () => {
    const api = fakeApi({
      "GET /api/quotes/WEGE3": (call: { headers: Record<string, string> }) =>
        call.headers.cookie
          ? new Response("{}", { status: 401 })
          : [{ date: "2026-12-01T00:00:00Z", close: "10.5", change_percent: 1 }],
    });
    vi.stubEnv("AUVP_ANALITICA_COOKIE", "kc-id-token=vencido");
    const result = await callAuvpTool(api.client, "auvp_analitica_get_quotes", { code: "WEGE3" });
    vi.unstubAllEnvs();
    expect(result.isError).toBeUndefined();
    expect(JSON.stringify(result.content[1])).toContain("sem login");
    expect(api.calls.map((call) => Boolean(call.headers.cookie))).toEqual([true, false]);
    expect(api.client.getAnaliticaCookieHeader()).toBe("kc-id-token=vencido");
  });

  it("trata a tela de login com HTTP 200 como 401", async () => {
    const api = fakeApi({ "GET /rankings/acoes/roe": LOGIN_PAGE });
    await expect(api.client.getAnaliticaText("/rankings/acoes/roe")).rejects.toMatchObject({ status: 401 });
  });

  it.each([
    [{ status: 404 }, 404],
    [{ status: 200, body: { message: "Unauthorized" } }, 401],
    [{ status: 200, body: { message: "Bad request" } }, 400],
  ])("reconhece erro dentro de HTTP 200: %j", async (body, status) => {
    const api = fakeApi({ "GET /api/codes": body });
    await expect(api.client.getAnalitica("/api/codes")).rejects.toMatchObject({ status });
  });
});

describe("Analítica: cotações", () => {
  it("calcula a variação sobre o fechamento anterior, sem usar a da AUVP", async () => {
    // A AUVP manda (abertura - fechamento) / abertura: positivo quando o preço cai.
    const api = fakeApi({
      "GET /api/quotes/PETR4": [
        { date: "2026-12-07T00:00:00.000Z", open: "42.19", close: "42.18", change_percent: 0.0002 },
        { date: "2026-12-08T00:00:00.000Z", open: "40.89", close: "40.59", change_percent: 0.0073 },
        { date: "2026-12-09T00:00:00.000Z", open: "40.7", close: "41.18", change_percent: -0.0118 },
      ],
    });
    const { data } = await api.run("auvp_analitica_get_quotes", { code: "PETR4" });
    expect(data).toEqual([
      { date: "2026-12-07", close: 42.18 },
      { date: "2026-12-08", close: 40.59, changePercent: -3.77 },
      { date: "2026-12-09", close: 41.18, changePercent: 1.45 },
    ]);
  });
});

describe("Analítica: parâmetros por rota", () => {
  it("traduz o período para o formato de cada rota", async () => {
    const api = fakeApi({
      "GET /api/balance": {}, "GET /api/dres": [], "GET /api/dividends": { data: [], lastDividend: null },
    });
    await api.run("auvp_analitica_get_balance", { codes: ["wege3"], indicators: ["roe"], years: 5 });
    await api.run("auvp_analitica_get_dres", { code: "WEGE3", metric: "lucro_liquido", years: 5 });
    await api.run("auvp_analitica_get_dividends", { code: "WEGE3", aggregate: "quarterly" });
    const params = api.calls.map((call) => Object.fromEntries(call.url.searchParams));
    expect(params[0]).toEqual({ codes: "WEGE3", indicators: "roe", period: "5" });
    expect(params[1]).toMatchObject({ period: "5Y", aggregate: "ANUAL" });
    expect(params[2]).toMatchObject({ period: "5Y", aggregate: "TRIMESTRAL" });
  });

  it("repete a chave dos indicadores e inclui o da ordenação", async () => {
    const api = fakeApi({ "GET /api/assets-list/query": { data: [], pagination: {} } });
    await api.run("auvp_analitica_screen_assets", { indicators: ["roe"], sortBy: "p_l" });
    expect(api.calls[0]!.url.searchParams.getAll("kpis")).toEqual(["roe", "p_l"]);
    expect(api.calls[0]!.url.searchParams.get("country")).toBe("BRA");
  });

  it("não confunde ausência de login com selo", async () => {
    const api = fakeApi({
      "GET /api/search/unified": { total: 2, items: [{ code: "A", rating: "gray" }, { code: "B", rating: "blue" }] },
    });
    const { data } = await api.run("auvp_analitica_search", { query: "a" });
    expect(data.items.map((item: { seal: string }) => item.seal)).toEqual(["Sem dados ou sem login", "Azulim"]);
  });

  it("reduz a simulação a um ponto por mês e ordena acionistas", async () => {
    const api = fakeApi({
      "GET /api/rentability/WEGE3": {
        final_value: 10,
        rentability: [{ date: "2026-01-02T0" }, { date: "2026-01-30T0", cdi_rentability: 1 }, { date: "2026-02-02T0" }],
        evolution: [], action_history: [],
      },
      "GET /api/share-holders": [null, { name: "B", positions: [{ type: "TOTAL", participation: 1 }] }, { name: "A", positions: [{ type: "TOTAL", participation: 9 }] }],
    });
    const simulation = await api.run("auvp_analitica_simulate_rentability", { code: "WEGE3" });
    expect(simulation.data.monthly).toEqual([{ date: "2026-01-30", cdi_rentability: 1 }, { date: "2026-02-02" }]);
    const holders = await api.run("auvp_analitica_list_share_holders", { code: "WEGE3" });
    expect(holders.data.map((holder: { name: string }) => holder.name)).toEqual(["A", "B"]);
  });

  it("descobre o emissor do ETF na página e reaproveita", async () => {
    const api = fakeApi({
      "GET /etfs/BOVA11": '<script>{\\"issuer_id\\":4023}</script>',
      "GET /api/etfs/portfolio": { data: [] },
      "GET /api/etfs/portfolio/sectors": [],
    });
    await api.run("auvp_analitica_get_etf_portfolio", { code: "bova11" });
    await api.run("auvp_analitica_get_etf_portfolio", { code: "BOVA11", view: "sectors" });
    expect(api.calls.map((call) => call.url.pathname)).toEqual([
      "/etfs/BOVA11", "/api/etfs/portfolio", "/api/etfs/portfolio/sectors",
    ]);
    expect(api.calls[1]!.url.searchParams.get("issuer_id")).toBe("4023");
  });
});

it("formata o ranking em linhas planas com posição contínua", () => {
  const result = formatAnaliticaRankingResponse({
    associated_key: "dividend_yield",
    data: [{ code: "SYNE3", type: "stock", value: 73.96, quote: "3.5", indicators: { p_l: { value: 8.31 } }, sector_average: { "10_years": 6.94 } }],
    pagination: { page: 2, limit: 10, total_pages: 27 },
  });
  expect(result.ranking.name).toBe("Dividend yield");
  expect(result.data[0]).toMatchObject({ position: 11, code: "SYNE3", price: "3.5", value: 73.96, p_l: 8.31, roe: null, media_hist_setor: 6.94 });
});
