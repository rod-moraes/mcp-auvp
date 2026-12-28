import { describe, expect, it } from "vitest";
import { fakeApi } from "./helpers/fake-api.js";

const transaction = {
  id: 7, amount: "-120.5", type: "DEBIT", date: "2026-11-03T12:00:00Z", description: "PADARIA",
  display_description: "Padaria", budgetId: 2, budget: { id: 2, name: "Conforto" },
  categoryId: 9, accountId: 3, user_account: { name: "Cartão", connector_image_url: "http://x" },
  reference_month: "2026-12-01T00:00:00Z", tagIds: [], ignore: false, is_internal_transfer: true,
  transaction_credit_data: { installments: 3, current_installment: 1 }, connectorImageUrl: "http://x",
};

describe("Finanças: leitura", () => {
  it("envia os filtros e devolve transações enxutas", async () => {
    const api = fakeApi({
      "GET /transactions": { totals: {}, filtered: {}, pagination: { page: 1 }, transactions: [transaction] },
    });
    const { data } = await api.run("auvp_financas_list_transactions", {
      from: "2026-11-01", to: "2026-11-30", accountIds: [3, "4"], description: "pad",
    });
    const params = Object.fromEntries(api.calls[0]!.url.searchParams);
    expect(params).toMatchObject({ from: "2026-11-01", accountIds: "3,4", limit: "50", page: "1" });
    expect(data.transactions).toEqual([{
      id: 7, date: "2026-11-03T12:00:00Z", description: "Padaria", amount: -120.5, type: "DEBIT",
      account: "Cartão", accountId: 3, budget: "Conforto", budgetId: 2, categoryId: 9,
      referenceMonth: "2026-12", installment: "1/3", internalTransfer: true,
    }]);
  });

  it("converte datas ISO para o formato de cada rota", async () => {
    const api = fakeApi({ "GET /dashboard/cashflow": {}, "GET /dashboard/summary": {} });
    await api.run("auvp_financas_get_cashflow", { from: "2026-11-01", to: "2026-11-30" });
    await api.run("auvp_financas_get_dashboard", { month: "2026-11" });
    expect(api.calls[0]!.url.search).toBe("?startDate=01%2F11%2F2026&endDate=30%2F11%2F2026");
    expect(api.calls[1]!.url.search).toBe("?date=11-2026");
  });

  it("resume o orçamento sem repetir transações", async () => {
    const api = fakeApi({
      "GET /budgets/monthly": {
        totals: { totalSpent: 1 },
        resume: [{ id: 1, name: "Conforto", transactions: [transaction, transaction] }],
        uncategorizedTransactions: [transaction],
        allTransactions: [transaction, transaction, transaction],
      },
    });
    const { data } = await api.run("auvp_financas_get_monthly_budget", { month: "2026-11" });
    expect(data).toEqual({
      totals: { totalSpent: 1 },
      budgets: [{ id: 1, name: "Conforto", transactionCount: 2 }],
      uncategorizedCount: 1,
    });
  });

  it("usa a chave de API no lugar do token quando configurada", async () => {
    const api = fakeApi({ "GET /loans": { loans: [] } }, { financasApiKey: "auvp_teste" });
    api.client.setBearerToken("token");
    await api.run("auvp_financas_list_loans");
    expect(api.calls[0]!.headers["x-api-key"]).toBe("auvp_teste");
    expect(api.calls[0]!.headers.authorization).toBeUndefined();
  });

  it("guarda em cache os dados de referência", async () => {
    const api = fakeApi({ "GET /banks": [{ id: 1, name: "Itaú", code: 341 }, { id: 2, name: "Nu", code: 260 }] });
    const first = await api.run("auvp_financas_search_banks", { query: "itau" });
    await api.run("auvp_financas_search_banks", { query: "260" });
    expect(first.data).toEqual([{ id: 1, name: "Itaú", code: 341 }]);
    expect(api.calls).toHaveLength(1);
  });
});

describe("Finanças: escrita", () => {
  it("cria transação com a data e o corpo que o site envia", async () => {
    const api = fakeApi({ "POST /transactions/manual": { status: 201, data: { id: 1 } } });
    const { data } = await api.run("auvp_financas_create_transaction", {
      description: "Mercado", amount: 50, type: "DEBIT", date: "2026-12-05", accountId: "3", installments: 2,
    });
    expect(data).toEqual({ id: 1 });
    expect(api.calls[0]!.body).toEqual({
      description: "Mercado", amount: 50, type: "DEBIT", date: "05-12-2026 12:00",
      accountId: 3, installments: 2, tagIds: [], ignore: false,
    });
  });

  it("altera só os campos enviados e relata cada transação", async () => {
    const api = fakeApi({ "PATCH /transactions/1": {}, "PATCH /transactions/2": new Response("{}", { status: 404 }) });
    const { data } = await api.run("auvp_financas_update_transactions", {
      transactions: [{ transactionId: 1, categoryId: null }, { transactionId: 2, tagIds: [5] }],
    });
    expect(api.calls.map((call) => call.body)).toEqual([{ categoryId: null }, { tagIds: [5] }]);
    expect(data.results[0]).toEqual({ id: 1, ok: true });
    expect(data.results[1]).toMatchObject({ id: 2, ok: false });
  });

  it("se a sessão vence no meio do lote, não refaz o que já apagou", async () => {
    const api = fakeApi({ "DELETE /transactions/1": {}, "DELETE /transactions/2": new Response("{}", { status: 401 }) });
    const { data } = await api.run("auvp_financas_delete_transactions", { transactionIds: [1, 2, 3] });
    expect(data.results.map((item: { ok: boolean }) => item.ok)).toEqual([true, false, false]);
    expect(api.calls.map((call) => call.url.pathname)).toEqual(["/transactions/1", "/transactions/2"]);
  });

  it("não devolve dados pessoais do perfil", async () => {
    const api = fakeApi({
      "GET /users/profile": { status: 200, data: { name: "Ana", email: "a@b.c", cpf: "1", month_start_day: 5 } },
      "GET /access/status": { planType: "x" },
    });
    expect((await api.run("auvp_financas_get_profile")).data.profile).toEqual({ name: "Ana", monthStartDay: 5 });
  });

  it("divide e desfaz a divisão", async () => {
    const api = fakeApi({ "POST /transactions/9/split": {}, "DELETE /transactions/9/split": {} });
    const parts = [{ amount: 10, description: "Minha" }, { amount: 5, description: "Outra", ignore: true }];
    await api.run("auvp_financas_split_transaction", { transactionId: 9, parts });
    await api.run("auvp_financas_split_transaction", { transactionId: 9 });
    expect(api.calls[0]!.body).toEqual({ parts: [{ ...parts[0], ignore: false }, parts[1]] });
    expect(api.calls[1]!.method).toBe("DELETE");
  });

  it.each([
    ["auvp_financas_update_budget_goals", { goals: [{ budgetId: 1, value: 60 }] }, "somar 100"],
    ["auvp_financas_update_budget_goals", { goals: [{ budgetId: 1, value: 50 }, { budgetId: 1, value: 50 }] }, "uma vez"],
    ["auvp_financas_update_transactions", { transactions: [{ transactionId: 1 }] }, "ao menos um campo"],
    ["auvp_financas_create_account", { name: "a", type: "CREDIT", subtype: "CHECKING_ACCOUNT", number: "1", balance: 0 }, "CREDIT_CARD"],
    ["auvp_financas_delete_transactions", { transactionIds: ["1/../2"] }, "Argumentos inválidos"],
    ["auvp_financas_get_bill_transactions", {}, "um dos dois"],
  ])("%s recusa argumentos inválidos sem chamar a API", async (name, args, message) => {
    const api = fakeApi({});
    const result = await api.run(name, args);
    expect(result.isError).toBe(true);
    expect(result.text).toContain(message);
    expect(api.calls).toEqual([]);
  });
});
