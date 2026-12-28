import { request } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardData, shiftMonth, type CallTool } from "../src/dashboard/data.js";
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

function get(url: string, headers: Record<string, string> = {}, method = "GET") {
  return new Promise<{ status: number; body: string; headers: Record<string, unknown> }>((resolve, reject) => {
    const call = request(url, { headers, method }, (response) => {
      let body = "";
      response.on("data", (chunk) => (body += chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body, headers: response.headers }));
    });
    call.on("error", reject);
    call.end();
  });
}

describe("servidor do painel", () => {
  const start = async (callTool: CallTool = async () => jsonResult({})) => {
    server = await startDashboardServer(new DashboardData(callTool, ALL_AUVP_MODULES));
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
    for (const path of ["/", "/app.js", "/style.css", "/api/networth"]) {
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

  it("não serve outros arquivos nem aceita parâmetro inválido", async () => {
    const { link, cookie } = await start();
    for (const path of ["/../../package.json", "/%2e%2e/package.json", "/api/constructor", "/api/"]) {
      expect((await get(link.origin + path, { cookie })).status, path).toBe(404);
    }
    for (const search of ["month=2026-13", "month=x", "page=0", "page=1.5"]) {
      expect((await get(`${link.origin}/api/budget?${search}`, { cookie })).status, search).toBe(400);
    }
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

  it("vira o ano ao trocar de mês", () => {
    expect([shiftMonth("2026-01", -1), shiftMonth("2026-12", 1), shiftMonth("2026-12", -11)]).toEqual(["2025-12", "2027-01", "2026-01"]);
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
