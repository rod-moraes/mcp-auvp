import { describe, expect, it } from "vitest";
import { parseFixedIncome } from "../src/analitica/fixed-income.js";
import { fakeApi } from "./helpers/fake-api.js";

const card = (id: number, name: string, minimum: string) => `
<a class="x" href="/renda-fixa/${id}"><div><h3 class="t">${name}</h3><span>LCA</span><span>FGC</span></div>
<div><h4>Investimento mínimo</h4><span>${minimum}</span></div>
<div><h4>Taxa</h4><span>IPCA+<!-- --> <!-- -->6.87<!-- -->%</span></div>
<div><h4>Vencimento</h4><span>15/05/2045</span></div></a>`;

describe("renda fixa", () => {
  it("lê os cartões da página e omite valores ausentes", () => {
    const html = `${card(1, "LCA &amp; Cia", "R$ 44,29")}${card(2, "Outro", "--")}<script>\\"totalPages\\":14</script>`;
    expect(parseFixedIncome(html, 2)).toEqual({
      page: 2,
      totalPages: 14,
      items: [
        { id: 1, name: "LCA & Cia", tags: ["LCA", "FGC"], minimum: "R$ 44,29", rate: "IPCA+ 6.87%", maturity: "15/05/2045" },
        { id: 2, name: "Outro", tags: ["LCA", "FGC"], rate: "IPCA+ 6.87%", maturity: "15/05/2045" },
      ],
    });
  });

  it("avisa quando a página muda, em vez de devolver vazio", () => {
    expect(() => parseFixedIncome("<html></html>", 1)).toThrow("mudou de formato");
  });
});

describe("recorrências e transferências", () => {
  it("interrompe sem apagar o mês nem os anteriores, salvo pedido", async () => {
    const api = fakeApi({ "POST /transaction-recurrences/7/cleanup": {} });
    await api.run("auvp_financas_stop_recurrence", { recurrenceId: 7, month: "2026-12" });
    expect(api.calls[0]!.body).toEqual({
      referenceMonth: "2026-12",
      deletePrevious: false,
      deleteCurrent: false,
      end: true,
    });
  });

  it.each<[string, object, string]>([
    ["auvp_financas_create_recurrence", { description: "a", type: "DEBIT", amount: 1, dayOfMonth: 5, startsOn: "2026-12" }, "budgetId"],
    ["auvp_financas_create_recurrence", { description: "a", type: "CREDIT", amount: 1, dayOfMonth: 5, startsOn: "2026-12", endsOn: "2026-11" }, "endsOn"],
    ["auvp_financas_create_transfer", { fromAccountId: 1, toAccountId: 1, amount: 1, date: "2026-12-01" }, "contas diferentes"],
    ["auvp_financas_pay_bill", { billId: "../accounts", fromAccountId: 1, amount: 1, date: "2026-12-01" }, "billId"],
  ])("%s recusa pedido inválido sem chamar a API", async (name, args, message) => {
    const api = fakeApi({});
    const { isError, text } = await api.run(name, args);
    expect(isError).toBe(true);
    expect(text).toContain(message);
    expect(api.calls).toEqual([]);
  });

  it("marca e desmarca transferência interna", async () => {
    const api = fakeApi({ "PATCH /transfers/5/mark": {}, "PATCH /transfers/5/unmark": {} });
    await api.run("auvp_financas_mark_transfer", { transactionId: 5, internal: true });
    await api.run("auvp_financas_mark_transfer", { transactionId: 5, internal: false });
    expect(api.calls.map((call) => call.url.pathname)).toEqual(["/transfers/5/mark", "/transfers/5/unmark"]);
  });
});

describe("cadastro de ativos na Carteira", () => {
  it("usa a rota que liga o ativo à cotação", async () => {
    const api = fakeApi({ "POST /users/assets/many": { insertedCount: 1 } });
    api.client.setCarteiraToken("t");
    const assets = [{ name: "PETR4", type: "acoes_nacionais", amount: 10 }];
    await api.run("auvp_carteira_create_assets", { assets });
    expect(api.calls.at(-1)).toMatchObject({ method: "POST", body: assets });
  });

  it.each<[object, string]>([
    [{ name: "PETR4", type: "acoes_nacionais", value: 10 }, "amount"],
    [{ name: "CDB", type: "rendafixa", amount: 1 }, "value"],
    [{ name: "PETR4", type: "acoes_nacionais", amount: 1, strength: 5 }, "nota"],
  ])("recusa %j", async (asset, message) => {
    const api = fakeApi({});
    const { isError, text } = await api.run("auvp_carteira_create_assets", { assets: [asset] });
    expect(isError).toBe(true);
    expect(text).toContain(message);
    expect(api.calls).toEqual([]);
  });
});

it("distingue bloqueio do site de falta de plano", async () => {
  const reply = (body: string) => new Response(body, { status: 403 });
  const blocked = fakeApi({ "GET /loans": reply("<html><title>403 Forbidden</title><center>cloudflare</center></html>") });
  expect((await blocked.run("auvp_financas_list_loans")).text).toContain("bloqueou temporariamente");
  const plan = fakeApi({ "GET /loans": reply('{"message":"Forbidden"}') });
  expect((await plan.run("auvp_financas_list_loans")).text).toContain("plano");
});
