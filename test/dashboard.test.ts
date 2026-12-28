import { request } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardData, isSectionName, shiftMonth, type CallTool } from "../src/dashboard/data.js";
import { mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileLayout, layoutPath, memoryLayout, type LayoutStore } from "../src/dashboard/layout.js";
import { startDashboardServer, type DashboardServer } from "../src/dashboard/server.js";
import { ALL_AUVP_MODULES } from "../src/mcp/modules.js";
import { errorResult, jsonResult } from "../src/mcp/tool-utils.js";
import { fakeApi } from "./helpers/fake-api.js";

const query = { month: "2026-12", page: 1 };
let server: DashboardServer | undefined;
afterEach(async () => {
  await server?.close();
  server = undefined;
});

function get(url: string, headers: Record<string, string> = {}, method = "GET", content?: string) {
  return new Promise<{ status: number; body: string; headers: Record<string, unknown> }>((resolve, reject) => {
    const length = content === undefined ? {} : { "content-length": String(Buffer.byteLength(content)) };
    const call = request(url, { headers: { ...headers, ...length }, method }, (response) => {
      let body = "";
      response.on("data", (chunk) => (body += chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body, headers: response.headers }));
    });
    call.on("error", reject);
    call.end(content);
  });
}

describe("servidor do painel", () => {
  // Nunca o arquivo de verdade: o teste não pode mexer no painel de quem o roda.
  const start = async (callTool: CallTool = async () => jsonResult({}), layout: LayoutStore = memoryLayout()) => {
    server = await startDashboardServer(new DashboardData(callTool, ALL_AUVP_MODULES), layout);
    const link = new URL(server.url);
    const first = await get(server.url);
    const cookie = String((first.headers["set-cookie"] as string[])[0]).split(";")[0]!;
    return { link, first, cookie };
  };

  it("só escuta neste computador e troca o código do link por um cookie", async () => {
    const { link, first, cookie } = await start();
    expect(link.hostname).toBe("127.0.0.1");
    expect(first.status).toBe(200);
    expect(String(first.headers["set-cookie"])).toMatch(/HttpOnly; SameSite=Strict/);
    expect(first.headers["content-security-policy"]).toContain("default-src 'none'");
    expect(first.headers["access-control-allow-origin"]).toBeUndefined();
    for (const path of ["/", "/app.js", "/state.js", "/ui.js", "/api.js", "/finance.js", "/market.js", "/widgets.js", "/board.js", "/edit.js", "/catalog.js", "/search.js", "/charts.js", "/sources.js", "/grid.js", "/insights.js", "/links.js", "/style.css", "/api/networth", "/api/layout"]) {
      expect((await get(link.origin + path, { cookie })).status, path).toBe(200);
    }
  });

  it("recusa quem não tem o código, outro Host e qualquer escrita", async () => {
    const callTool = vi.fn<CallTool>(async () => jsonResult({}));
    const { link, cookie } = await start(callTool);
    for (const path of ["/", "/app.js", "/api/networth", "/?k=errado"]) {
      expect((await get(link.origin + path)).status, path).toBe(401);
    }
    expect((await get(`${link.origin}/api/networth${link.search}`)).status).toBe(401);
    expect((await get(`${link.origin}/api/networth`, { cookie, host: "evil.example" })).status).toBe(403);
    expect((await get(`${link.origin}/api/networth`, { cookie }, "POST")).status).toBe(405);
    expect(callTool).not.toHaveBeenCalled();
  });

  const tab = (widgets: object[] = []) => ({ id: "aba", name: "Minha aba", widgets });
  const widget = { id: "w1", type: "networth", x: 9, w: 4 };

  it("serve todo módulo que a página importa", async () => {
    const { link, cookie } = await start();
    const pending = ["/app.js"];
    const seen = new Set<string>();
    for (let path; (path = pending.pop()); ) {
      if (seen.has(path)) continue;
      seen.add(path);
      const { status, body } = await get(link.origin + path, { cookie });
      expect(status, path).toBe(200);
      pending.push(...[...body.matchAll(/from "\.(\/[a-z]+\.js)"/g)].map((match) => match[1]!));
    }
    expect(seen.size).toBeGreaterThan(8);
  });

  const chart = { data: "quotes", type: "line", options: { codes: "WEGE3 ITUB4", span: "1y" }, title: "Minha dupla" };

  it("guarda abas, gráficos e preferências, e já abre no tema salvo", async () => {
    const { link, cookie } = await start();
    const put = (body: unknown, headers: Record<string, string> = {}) =>
      get(`${link.origin}/api/layout`, { cookie, origin: link.origin, "content-type": "application/json", ...headers }, "PUT", typeof body === "string" ? body : JSON.stringify(body));
    const saved = async () => JSON.parse((await get(`${link.origin}/api/layout`, { cookie })).body);
    const tabs = [tab([widget, { id: "w2", type: "chart", x: 1, w: 6, chart }])];
    const prefs = { theme: "dark", hidden: true, visits: { "https://financas.auvp.com.br/dashboard/budget": 3 } };
    expect((await put({ tabs, revision: "r1", prefs })).status).toBe(204);
    expect(await saved()).toEqual({ tabs, prefs, revision: "r1", modules: [...ALL_AUVP_MODULES] });
    expect((await get(`${link.origin}/`, { cookie })).body).toContain('name="color-scheme" content="dark"');
    const next = { base: "r1", revision: "r2" };
    for (const bad of [
      "{", "[]", { extra: 1 }, { tabs }, { ...next, tabs: [] }, { ...next, tabs: [tab([{ ...widget, x: 10 }])] }, { ...next, tabs: [tab([{ ...widget, type: "<b>" }])] }, { ...next, tabs: [tab([widget, widget])] },
      { ...next, tabs: [tab(), tab()] }, { prefs: { theme: "x" } }, { ...next, tabs: [tab([{ ...widget, pick: "a\nb" }])] }, { ...next, tabs: [tab([{ ...widget, chart: { ...chart, options: { codes: "<b>" } } }])] }, { ...next, tabs: [tab([{ ...widget, chart: { ...chart, script: "x" } }])] },
    ]) {
      expect((await put(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await put("x".repeat(70_000))).status).toBe(413);
    expect((await saved()).tabs).toEqual(tabs);
  });

  it("uma janela antiga não apaga o que foi feito em outra", async () => {
    const { link, cookie } = await start();
    const put = async (body: unknown) => (await get(`${link.origin}/api/layout`, { cookie, origin: link.origin, "content-type": "application/json" }, "PUT", JSON.stringify(body))).status;
    const saved = async () => JSON.parse((await get(`${link.origin}/api/layout`, { cookie })).body);
    expect(await put({ tabs: [tab()], revision: "r1" })).toBe(204);
    // Preferência sozinha não mexe nas abas; abas sobre uma versão velha são recusadas.
    expect(await put({ prefs: { hidden: true } })).toBe(204);
    expect(await put({ tabs: null, revision: "r2" })).toBe(409);
    expect(await put({ tabs: null, revision: "r2", base: "r0" })).toBe(409);
    expect(await saved()).toMatchObject({ tabs: [tab()], prefs: { hidden: true }, revision: "r1" });
    // Voltar ao modelo guarda as abas de antes.
    expect(await put({ tabs: null, revision: "r2", base: "r1" })).toBe(204);
    expect(await saved()).toMatchObject({ previous: [tab()], revision: "r2" });
    expect((await saved()).tabs).toBeUndefined();
    expect(await put({ tabs: [tab([widget])], revision: "r3", base: "r2" })).toBe(204);
    expect((await saved()).previous).toBeUndefined();
  });

  it("só a própria página grava, e só o layout", async () => {
    const { link, cookie } = await start();
    const json = { "content-type": "application/json" };
    const url = `${link.origin}/api/layout`;
    expect((await get(url, { ...json, origin: link.origin }, "PUT", "{}")).status).toBe(401);
    expect((await get(url, { ...json, cookie }, "PUT", "{}")).status).toBe(403);
    expect((await get(url, { ...json, cookie, origin: "https://evil.example" }, "PUT", "{}")).status).toBe(403);
    expect((await get(url, { cookie, origin: link.origin, "content-type": "text/plain" }, "PUT", "{}")).status).toBe(403);
    for (const [path, method] of [["/api/layout", "POST"], ["/api/layout", "DELETE"], ["/api/budget", "PUT"], ["/", "PUT"]] as const) {
      expect((await get(link.origin + path, { ...json, cookie, origin: link.origin }, method, "{}")).status, `${method} ${path}`).toBe(405);
    }
  });

  it("não serve outros arquivos nem aceita parâmetro inválido", async () => {
    const { link, cookie } = await start();
    for (const path of ["/../../package.json", "/%2e%2e/package.json", "/api/constructor", "/api/"]) {
      expect((await get(link.origin + path, { cookie })).status, path).toBe(404);
    }
    for (const search of ["month=2026-13", "month=x", "page=0", "page=1.5"]) {
      expect((await get(`${link.origin}/api/budget?${search}`, { cookie })).status, search).toBe(400);
    }
    for (const path of ["asset", "asset?pick=..%2Fx", "asset?pick=wege3", "ranking?pick=acoes", "leaderboard?pick=x", "forum?pick=A%20B", "dictionary?pick=%3Cb%3E", "quotes?pick=WEGE3", "quotes?pick=A1+B2+C3+D4+E5:1y", "quotes?pick=WEGE3:2y", "versus?pick=WEGE3+ITUB4:1", "indicator?pick=WEGE3:x", "etf?pick=BOVA11", "budgethistory?pick=99"]) {
      expect((await get(`${link.origin}/api/${path}`, { cookie })).status, path).toBe(400);
    }
    expect((await get(`${link.origin}/api/asset?pick=WEGE3`, { cookie })).status).toBe(200);
  });
});

describe("dados do painel", () => {
  it("não consulta módulo desligado", async () => {
    const callTool = vi.fn<CallTool>();
    const data = new DashboardData(callTool, ["carteira"]);
    expect(await data.get("networth", query)).toEqual({ status: "off" });
    expect(callTool).not.toHaveBeenCalled();
  });

  it("guarda por cinco minutos e limita o botão de atualizar", async () => {
    let now = 0;
    const callTool = vi.fn<CallTool>(async () => jsonResult({ netWorth: 1 }));
    const data = new DashboardData(callTool, ALL_AUVP_MODULES, () => now);
    await data.get("networth", query);
    now = 10_000;
    await data.get("networth", query, true);
    expect(callTool).toHaveBeenCalledTimes(1);
    now = 31_000;
    await data.get("networth", query, true);
    expect(callTool).toHaveBeenCalledTimes(2);
    now = 31_000 + 5 * 60_000;
    await data.get("networth", { ...query, month: "2026-11" });
    expect(callTool).toHaveBeenCalledTimes(3);
  });

  it("mostra o erro e tenta de novo na próxima visita", async () => {
    const callTool = vi.fn<CallTool>()
      .mockResolvedValueOnce(errorResult("sessão vencida"))
      .mockResolvedValueOnce(jsonResult({ netWorth: 1 }));
    const data = new DashboardData(callTool, ALL_AUVP_MODULES);
    expect(await data.get("networth", query)).toEqual({ status: "error", message: "sessão vencida" });
    expect((await data.get("networth", query)).status).toBe("ok");
  });

  it("nunca passa de três consultas ao mesmo tempo", async () => {
    let active = 0;
    let peak = 0;
    const data = new DashboardData(async () => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active -= 1;
      return jsonResult({ accounts: [] });
    }, ALL_AUVP_MODULES);
    const names = ["summary", "networth", "cashflow", "budget", "daily", "accounts", "portfolio"] as const;
    await Promise.all(names.map((name) => data.get(name, query)));
    expect(peak).toBe(3);
  });

  it("junta selo e indicadores aos ativos de bolsa, e segue sem eles", async () => {
    const positions = [{ code: "WEGE3", balance: 1 }, { code: "00.000/0001", balance: 2 }];
    const load = (analitica: ReturnType<typeof jsonResult>) =>
      new DashboardData(
        async (name, args) => {
          if (name === "auvp_financas_list_investments") return jsonResult({ positions });
          expect(args.codes).toEqual(["WEGE3"]);
          return analitica;
        },
        ALL_AUVP_MODULES,
      ).get("investments", query);
    const asset = { code: "WEGE3", type: "stock", seal: "Azulim", indicators: { p_vp: "9.9" } };
    expect(await load(jsonResult([asset]))).toMatchObject({
      data: { marketAvailable: true, positions: [{ market: { seal: "Azulim", p_vp: "9.9" } }, { code: "00.000/0001" }] },
    });
    expect(await load(errorResult("fora do ar"))).toMatchObject({ status: "ok", data: { marketAvailable: false } });
  });

  it("não manda ao navegador os lançamentos da fatura aberta", async () => {
    const data = new DashboardData(async (name) =>
      jsonResult(name === "auvp_financas_list_accounts"
        ? { accounts: [{ id: 3, type: "CREDIT", name: "Azul" }] }
        : { openBill: { projectedTotal: 9, settlements: [{ card_last_digits: "1234" }] }, bills: [] }), ALL_AUVP_MODULES);
    expect(await data.get("accounts", query)).toMatchObject({ data: { cards: [{ openBill: { projectedTotal: 9 } }] } });
    expect(JSON.stringify(await data.get("accounts", query))).not.toContain("1234");
  });

  it("separa por escolha o que cada widget pede", async () => {
    const callTool = vi.fn<CallTool>(async (_name, args) => jsonResult({ code: args.code }));
    const data = new DashboardData(callTool, ALL_AUVP_MODULES);
    const load = (pick: string) => data.get("dividends", { ...query, pick });
    expect(await load("WEGE3")).toMatchObject({ data: { code: "WEGE3" } });
    expect(await load("ITSA4")).toMatchObject({ data: { code: "ITSA4" } });
    await load("WEGE3");
    expect(callTool).toHaveBeenCalledTimes(2);
  });

  it("a variação do dia sai dos preços diários, não dos semanais", async () => {
    const data = new DashboardData(async (name, { period }) => jsonResult(name !== "auvp_analitica_get_quotes" ? {} : period === "1m" ? [{ date: "2026-12-22", close: 100 }, { date: "2026-12-23", close: 101 }] : [{ date: "2026-12-16", close: 50 }, { date: "2026-12-23", close: 101 }]), ALL_AUVP_MODULES);
    const result = await data.get("asset", { ...query, pick: "WEGE3" }) as { data: { recent: { change: number; date: string } } };
    expect(result.data.recent.change).toBeCloseTo(1);
    expect(result.data.recent.date).toBe("2026-12-23");
  });

  it("código que não existe vira resposta vazia; outra falha continua sendo falha", async () => {
    const answer = (text: string) => new DashboardData(async () => ({ isError: true, content: [{ type: "text", text }] }), ALL_AUVP_MODULES);
    const missing = answer("A AUVP respondeu HTTP 404 em https://exemplo");
    expect(await missing.get("versus", { ...query, pick: "XXXX9:1" })).toMatchObject({ status: "ok", data: { months: [] } });
    expect(await missing.get("asset", { ...query, pick: "XXXX9" })).toMatchObject({ status: "ok", data: { asset: null } });
    expect(await answer("HTTP 500").get("versus", { ...query, pick: "WEGE3:1" })).toMatchObject({ status: "error" });
  });

  it("mostra o ativo mesmo sem o histórico de preços", async () => {
    const data = new DashboardData(async (name) => (name === "auvp_analitica_get_quotes" ? errorResult("fora do ar") : jsonResult({ price: "R$ 1,00" })), ALL_AUVP_MODULES);
    expect(await data.get("asset", { ...query, pick: "WEGE3" })).toMatchObject({ status: "ok", data: { asset: { price: "R$ 1,00" }, quotes: [] } });
  });

  it("soma os gastos sem contar aporte, transferência nem item ignorado, em todas as páginas", async () => {
    const spent = (extra: object) => ({ type: "DEBIT", amount: -10, account: "Conta", categoryId: 1, description: "Padaria", ...extra });
    const callTool = vi.fn<CallTool>(async (name, args) => {
      if (name === "auvp_financas_get_monthly_budget") return jsonResult({ budgets: [{ name: "Metas", kind: "SAVINGS" }] });
      if (name === "auvp_financas_list_reference") return jsonResult({ categories: [{ id: 1, description: "Mercado" }] });
      return jsonResult({ pagination: { totalCount: 101 }, transactions: args.page === 1
        ? [spent({}), spent({ description: "padaria ", amount: -5 }), spent({ ignored: true }), spent({ internalTransfer: true }), spent({ budget: "Metas" }), spent({ type: "CREDIT", amount: 99 })]
        : [spent({ amount: -40, categoryId: 9, account: "Cartão" })] });
    });
    const result = await new DashboardData(callTool, ALL_AUVP_MODULES).get("breakdown", query);
    expect(result).toMatchObject({ data: {
      category: [{ name: "Sem categoria", value: 40, count: 1 }, { name: "Mercado", value: 15, count: 2 }],
      place: [{ name: "Padaria", value: 55, count: 3 }], account: [{ name: "Cartão", value: 40 }, { name: "Conta", value: 15 }], partial: false,
    } });
  });

  it("a rentabilidade contra o CDI inclui os proventos, não só o preço", async () => {
    const callTool = vi.fn<CallTool>(async (name) => jsonResult(name === "auvp_financas_list_investments" ? { positions: [{ code: "HGLG11", quantity: 1, balance: 1 }] } : {
      total_invested: 1000, balanceByMonth: [{ date: "2025-12-28", balance: 1000 }, { date: "2026-12-28", balance: 1029 }],
      monthly: [{ date: "2025-12-30", quote_rentability: 0, cdi_rentability: 0 }, { date: "2026-12-28", quote_rentability: -0.055, cdi_rentability: 0.139 }],
    }));
    const data = new DashboardData(callTool, ALL_AUVP_MODULES);
    const { data: versus } = await data.get("versus", { ...query, pick: "HGLG11:1" }) as { data: { months: Array<Record<string, number>> } };
    expect(versus.months.at(-1)!.own).toBeCloseTo(2.9);
    expect(versus.months.at(-1)!.price).toBeCloseTo(-5.5);
    expect(callTool.mock.calls[0]![1]).toMatchObject({ reinvestDividends: true });
    const { data: returns } = await data.get("returns", query) as { data: { assets: Array<Record<string, number>> } };
    expect(returns.assets[0]!.own).toBeCloseTo(2.9);
    expect(returns.assets[0]!.cdi).toBeCloseTo(13.9);
  });

  it("proventos a receber usam a quantidade somada das corretoras", async () => {
    const own = { code: "ITSA4", quantity: 100, balance: 1 };
    const data = new DashboardData(async (name) => jsonResult(name === "auvp_financas_list_investments" ? { positions: [own, own, { code: "TD1", quantity: 3 }] } : { lastDividend: { value: 0.1, paymentDate: "2027-01-04", exDate: "2026-11-30" } }), ALL_AUVP_MODULES);
    expect(await data.get("payouts", query)).toMatchObject({ data: { payouts: [{ code: "ITSA4", quantity: 200, value: 0.1 }] } });
  });

  it("um código errado não derruba a comparação de preços", async () => {
    const data = new DashboardData(async (_name, { code }) => (code === "XXXX3" ? errorResult("não existe") : jsonResult(Array.from({ length: 900 }, (_, index) => ({ date: `2026-01-01T${index}`, close: index })))), ALL_AUVP_MODULES);
    const result = await data.get("quotes", { ...query, pick: "WEGE3 XXXX3:max" }) as { data: { series: Array<{ code: string; points: Array<{ close: number }> }> } };
    expect(result.data.series.map((item) => item.code)).toEqual(["WEGE3", "XXXX3"]);
    expect(result.data.series[0]!.points.length).toBeLessThanOrEqual(400);
    expect(result.data.series[0]!.points.at(-1)!.close).toBe(899);
    expect(result.data.series[1]!.points).toEqual([]);
  });

  it("todo widget e todo gráfico pedem seções que existem", async () => {
    const catalog = (await Promise.all(["widgets", "sources"].map((name) => readFile(new URL(`../assets/dashboard/${name}.js`, import.meta.url), "utf8")))).join("\n");
    const names = [...catalog.matchAll(/(?:needs|optional): \[([^\]]*)\]/g)].flatMap((match) => [...match[1]!.matchAll(/"([a-z]+)"/g)].map((name) => name[1]!));
    expect(names.length).toBeGreaterThan(40);
    expect(names.filter((name) => !isSectionName(name))).toEqual([]);
  });

  it("vira o ano ao trocar de mês", () => {
    expect([shiftMonth("2026-01", -1), shiftMonth("2026-12", 1), shiftMonth("2026-12", -11)]).toEqual(["2025-12", "2027-01", "2026-01"]);
  });
});

describe("arquivo do layout", () => {
  const tabs = [{ id: "a", name: "Aba", widgets: [] }];

  it("cria o arquivo só para o dono e devolve o que gravou", async () => {
    const folder = await mkdtemp(join(tmpdir(), "auvp-"));
    const path = join(folder, "nova", "dashboard.json");
    const store = fileLayout(path);
    expect(await store.read()).toEqual({});
    expect(await store.write({ tabs, revision: "r1" })).toBe("ok");
    expect(await store.write({ tabs: "x", revision: "r2", base: "r1" })).toBe("invalid");
    expect(await store.write({ tabs, revision: "r2" })).toBe("stale");
    expect(await fileLayout(path).read()).toEqual({ tabs, revision: "r1" });
    // No Windows não há permissão POSIX: a pasta do usuário já é só dele.
    if (process.platform !== "win32") expect((await stat(path)).mode & 0o777).toBe(0o600);
    // Gravações seguidas, sem esperar a resposta de cada uma.
    await Promise.all([2, 3, 4].map((step) => store.write({ tabs, base: `r${step - 1}`, revision: `r${step}`, prefs: { visits: { "https://auvp.com.br/": step } } })));
    expect(await store.read()).toEqual({ tabs, revision: "r4", prefs: { visits: { "https://auvp.com.br/": 4 } } });
    expect(await readdir(join(folder, "nova"))).toEqual(["dashboard.json"]);
  });

  it("com o arquivo estragado, abre no modelo e guarda uma cópia antes de regravar", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "auvp-")), "dashboard.json");
    await writeFile(path, '{"tabs": quebrado');
    const store = fileLayout(path);
    expect(await store.read()).toEqual({});
    await store.write({ tabs, revision: "r1" });
    expect(await readFile(`${path}.antigo`, "utf8")).toBe('{"tabs": quebrado');
    expect(await store.read()).toEqual({ tabs, revision: "r1" });
  });

  it("deixa trocar o lugar do arquivo", () => {
    expect(layoutPath({ AUVP_DASHBOARD_LAYOUT_FILE: "/tmp/x.json" })).toBe(resolve("/tmp/x.json"));
    expect(layoutPath({})).toMatch(/\.auvp-financas[\\/]dashboard\.json$/);
  });
});

it("a tool devolve sempre o mesmo endereço local e nenhum dado da conta", async () => {
  const api = fakeApi({});
  const first = await api.run("auvp_open_dashboard", { openBrowser: false }, true);
  const second = await api.run("auvp_open_dashboard", { openBrowser: false }, true);
  expect(first.data.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/\?k=[\w-]{32}$/);
  expect(second.data.url).toBe(first.data.url);
  expect(Object.keys(first.data)).toEqual(["url", "opened", "note"]);
  expect(api.calls).toEqual([]);
});
